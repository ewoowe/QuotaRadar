import { ProviderError } from "../core/errors.js";
import type { ProviderSnapshot, QuotaEnvelope } from "../core/types.js";
import type { QuotaFetcher } from "../providers/workbuddy/client.js";
import type { CookieSource } from "../providers/workbuddy/cookie.js";

export interface QuotaServiceOptions {
  cookieSource: CookieSource;
  fetcher: QuotaFetcher;
  cacheTtlMs: number;
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export interface GetQuotaOptions {
  force?: boolean;
}

const DEFAULT_INGEST_STALE_MS = 10 * 60_000;

export class QuotaService {
  private readonly cookieSource: CookieSource;
  private readonly fetcher: QuotaFetcher;
  private readonly cacheTtlMs: number;
  private readonly ingestStaleAfterMs: number;
  private readonly now: () => Date;

  private cache: { snapshot: ProviderSnapshot; expiresAtMs: number } | null = null;
  private ingested: { snapshot: ProviderSnapshot; receivedAtMs: number } | null = null;
  private inFlight: Promise<QuotaEnvelope> | null = null;
  private epoch = 0;

  constructor(options: QuotaServiceOptions) {
    this.cookieSource = options.cookieSource;
    this.fetcher = options.fetcher;
    this.cacheTtlMs = options.cacheTtlMs;
    this.ingestStaleAfterMs = options.ingestStaleAfterMs ?? DEFAULT_INGEST_STALE_MS;
    this.now = options.now ?? (() => new Date());
  }

  /**
   * Accepts a snapshot pushed by the browser extension. Ingested snapshots take
   * precedence over cookie-based collection because the browser request is made
   * inside the user's already authenticated WorkBuddy page.
   */
  acceptIngestedSnapshot(snapshot: ProviderSnapshot): QuotaEnvelope {
    const now = this.now();
    this.cache = null;
    this.ingested = { snapshot, receivedAtMs: now.getTime() };
    return this.ingestedEnvelope(this.ingested, now, false);
  }

  /**
   * Last known snapshot (ingested browser/Playwright data or cookie cache),
   * used to keep showing stale data when an active refresh fails.
   */
  peekSnapshot(): ProviderSnapshot | null {
    return this.ingested?.snapshot ?? this.cache?.snapshot ?? null;
  }

  /** Drops cached and ingested data, e.g. after the user clears credentials. */
  clearSnapshots(): void {
    this.epoch += 1;
    this.cache = null;
    this.ingested = null;
  }

  async getQuota(options: GetQuotaOptions = {}): Promise<QuotaEnvelope> {
    if (this.inFlight) {
      return this.inFlight;
    }

    const now = this.now();
    if (this.ingested) {
      return this.ingestedEnvelope(this.ingested, now, true);
    }
    if (!options.force && this.cache && now.getTime() < this.cache.expiresAtMs) {
      return this.okEnvelope(this.cache.snapshot, now, true);
    }

    const epoch = this.epoch;
    const task = this.refresh(now, epoch);
    this.inFlight = task;

    try {
      return await task;
    } finally {
      if (this.inFlight === task) {
        this.inFlight = null;
      }
    }
  }

  private ingestedEnvelope(
    entry: { snapshot: ProviderSnapshot; receivedAtMs: number },
    checkedAt: Date,
    cached: boolean,
  ): QuotaEnvelope {
    const ageMs = Math.max(0, checkedAt.getTime() - entry.receivedAtMs);
    return {
      status: "ok",
      snapshot: entry.snapshot,
      stale: ageMs > this.ingestStaleAfterMs,
      cached,
      checkedAt: checkedAt.toISOString(),
      error: null,
    };
  }

  private okEnvelope(
    snapshot: ProviderSnapshot,
    checkedAt: Date,
    cached: boolean,
  ): QuotaEnvelope {
    return {
      status: "ok",
      snapshot,
      stale: false,
      cached,
      checkedAt: checkedAt.toISOString(),
      error: null,
    };
  }

  private errorEnvelope(
    status: "error" | "auth_required",
    code: string,
    message: string,
    snapshot: ProviderSnapshot | null,
    checkedAt: Date,
  ): QuotaEnvelope {
    return {
      status,
      snapshot,
      stale: snapshot !== null,
      cached: false,
      checkedAt: checkedAt.toISOString(),
      error: { code, message },
    };
  }

  private notConfiguredEnvelope(checkedAt: Date): QuotaEnvelope {
    return {
      status: "not_configured",
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt: checkedAt.toISOString(),
      error: {
        code: "WORKBUDDY_NOT_CONFIGURED",
        message: "尚未配置 WorkBuddy 数据源，可使用浏览器扩展或登录 Cookie。",
      },
    };
  }

  private async refresh(checkedAt: Date, epoch: number): Promise<QuotaEnvelope> {
    let cookie: string | null;

    try {
      cookie = await this.cookieSource.getCookie();
    } catch {
      if (epoch !== this.epoch) {
        return this.notConfiguredEnvelope(checkedAt);
      }
      return this.errorEnvelope(
        "error",
        "WORKBUDDY_COOKIE_READ_FAILED",
        "无法读取 WorkBuddy 登录 Cookie 文件，请检查文件权限。",
        this.cache?.snapshot ?? null,
        checkedAt,
      );
    }

    if (epoch !== this.epoch) {
      return this.notConfiguredEnvelope(checkedAt);
    }

    if (!cookie) {
      return this.notConfiguredEnvelope(checkedAt);
    }

    try {
      const snapshot = await this.fetcher.fetchQuota(cookie);
      if (epoch !== this.epoch) {
        return this.notConfiguredEnvelope(checkedAt);
      }
      const completedAt = this.now();
      this.cache = {
        snapshot,
        expiresAtMs: completedAt.getTime() + this.cacheTtlMs,
      };
      return this.okEnvelope(snapshot, checkedAt, false);
    } catch (error) {
      if (epoch !== this.epoch) {
        return this.notConfiguredEnvelope(checkedAt);
      }
      const providerError = error instanceof ProviderError ? error : null;

      if (providerError?.code === "AUTH_REQUIRED") {
        // An expired session cannot be fixed by retrying or by serving cache.
        this.cache = null;
        return this.errorEnvelope(
          "auth_required",
          "WORKBUDDY_AUTH_REQUIRED",
          providerError.message,
          null,
          checkedAt,
        );
      }

      const fallback = this.cache?.snapshot ?? null;
      return this.errorEnvelope(
        "error",
        `WORKBUDDY_${providerError?.code ?? "UNKNOWN_ERROR"}`,
        providerError?.message ?? "WorkBuddy 额度查询失败，请稍后重试。",
        fallback,
        checkedAt,
      );
    }
  }
}
