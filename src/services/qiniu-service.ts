import { ProviderError } from "../core/errors.js";
import type { QiniuSnapshot, QuotaEnvelope } from "../core/types.js";
import type { QiniuCookieSource } from "../providers/qiniu/cookie.js";
import type { QiniuQuotaFetcher } from "../providers/qiniu/client.js";
import { normalizeQiniuSnapshot } from "../providers/qiniu/normalize.js";

export interface QiniuServiceOptions {
  cookieSource: QiniuCookieSource;
  fetcher: QiniuQuotaFetcher;
  cacheTtlMs: number;
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export interface GetQiniuQuotaOptions {
  force?: boolean;
}

const DEFAULT_INGEST_STALE_MS = 10 * 60_000;

export class QiniuService {
  private readonly cookieSource: QiniuCookieSource;
  private readonly fetcher: QiniuQuotaFetcher;
  private readonly cacheTtlMs: number;
  private readonly ingestStaleAfterMs: number;
  private readonly now: () => Date;

  private cache: { snapshot: QiniuSnapshot; expiresAtMs: number } | null = null;
  /** Snapshot accepted from the Playwright browser session; takes priority over cookie cache. */
  private playwrightSnapshot: QiniuSnapshot | null = null;
  private playwrightReceivedAtMs: number | null = null;
  private inFlight: Promise<QuotaEnvelope> | null = null;
  private epoch = 0;

  constructor(options: QiniuServiceOptions) {
    this.cookieSource = options.cookieSource;
    this.fetcher = options.fetcher;
    this.cacheTtlMs = options.cacheTtlMs;
    this.ingestStaleAfterMs = options.ingestStaleAfterMs ?? DEFAULT_INGEST_STALE_MS;
    this.now = options.now ?? (() => new Date());
  }

  /** Accepts a snapshot collected from the persistent Playwright browser profile. */
  acceptSnapshot(snapshot: QiniuSnapshot): QuotaEnvelope {
    const now = this.now();
    this.playwrightSnapshot = snapshot;
    this.playwrightReceivedAtMs = now.getTime();
    return {
      status: "ok",
      snapshot,
      stale: false,
      cached: false,
      checkedAt: now.toISOString(),
      error: null,
    };
  }

  /** Accepts a snapshot collected directly with a saved web-session Cookie. */
  acceptDirectSnapshot(snapshot: QiniuSnapshot): QuotaEnvelope {
    const now = this.now();
    this.cache = {
      snapshot,
      expiresAtMs: now.getTime() + this.cacheTtlMs,
    };
    return this.okEnvelope(snapshot, now, false);
  }

  peekSnapshot(): QiniuSnapshot | null {
    return this.playwrightSnapshot ?? this.cache?.snapshot ?? null;
  }

  /** Drops cached and Playwright snapshots, e.g. after clear credentials or logout. */
  clearSnapshot(): void {
    this.epoch += 1;
    this.cache = null;
    this.playwrightSnapshot = null;
    this.playwrightReceivedAtMs = null;
  }

  async getQuota(options: GetQiniuQuotaOptions = {}): Promise<QuotaEnvelope> {
    if (this.inFlight) {
      return this.inFlight;
    }

    const now = this.now();
    if (this.playwrightSnapshot && this.playwrightReceivedAtMs !== null) {
      const ageMs = Math.max(0, now.getTime() - this.playwrightReceivedAtMs);
      return {
        status: "ok",
        snapshot: this.playwrightSnapshot,
        stale: ageMs > this.ingestStaleAfterMs,
        cached: true,
        checkedAt: now.toISOString(),
        error: null,
      };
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

  private okEnvelope(
    snapshot: QiniuSnapshot,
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
    snapshot: QiniuSnapshot | null,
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
        code: "QINIU_NOT_CONFIGURED",
        message: "尚未配置七牛云登录 Cookie。",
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
        "QINIU_COOKIE_READ_FAILED",
        "无法读取七牛云 Cookie 文件，请检查文件权限。",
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
      const raw = await this.fetcher.fetchQuota(cookie);
      if (epoch !== this.epoch) {
        return this.notConfiguredEnvelope(checkedAt);
      }
      const snapshot = normalizeQiniuSnapshot(raw, checkedAt);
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
        this.cache = null;
        return this.errorEnvelope(
          "auth_required",
          "QINIU_AUTH_REQUIRED",
          providerError.message,
          null,
          checkedAt,
        );
      }

      const fallback = this.cache?.snapshot ?? null;
      return this.errorEnvelope(
        "error",
        `QINIU_${providerError?.code ?? "UNKNOWN_ERROR"}`,
        providerError?.message ?? "七牛云资源包查询失败，请稍后重试。",
        fallback,
        checkedAt,
      );
    }
  }
}
