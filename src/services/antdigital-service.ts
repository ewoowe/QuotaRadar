import { ProviderError } from "../core/errors.js";
import type { AntDigitalSnapshot, QuotaEnvelope } from "../core/types.js";
import type { AntDigitalCookieSource } from "../providers/antdigital/cookie.js";
import type { AntDigitalQuotaFetcher } from "../providers/antdigital/client.js";
import { normalizeAntDigitalSnapshot } from "../providers/antdigital/normalize.js";

export interface AntDigitalServiceOptions {
  cookieSource: AntDigitalCookieSource;
  fetcher: AntDigitalQuotaFetcher;
  cacheTtlMs: number;
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export interface GetAntDigitalQuotaOptions {
  force?: boolean;
}

const DEFAULT_INGEST_STALE_MS = 10 * 60_000;

export class AntDigitalService {
  private readonly cookieSource: AntDigitalCookieSource;
  private readonly fetcher: AntDigitalQuotaFetcher;
  private readonly cacheTtlMs: number;
  private readonly ingestStaleAfterMs: number;
  private readonly now: () => Date;

  private cache: { snapshot: AntDigitalSnapshot; expiresAtMs: number } | null = null;
  /** Snapshot accepted from the Playwright browser session; takes priority over cookie cache. */
  private playwrightSnapshot: AntDigitalSnapshot | null = null;
  private playwrightReceivedAtMs: number | null = null;
  private inFlight: Promise<QuotaEnvelope> | null = null;
  private epoch = 0;

  constructor(options: AntDigitalServiceOptions) {
    this.cookieSource = options.cookieSource;
    this.fetcher = options.fetcher;
    this.cacheTtlMs = options.cacheTtlMs;
    this.ingestStaleAfterMs = options.ingestStaleAfterMs ?? DEFAULT_INGEST_STALE_MS;
    this.now = options.now ?? (() => new Date());
  }

  /** Accepts a snapshot collected from the persistent Playwright browser profile. */
  acceptSnapshot(snapshot: AntDigitalSnapshot): QuotaEnvelope {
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
  acceptDirectSnapshot(snapshot: AntDigitalSnapshot): QuotaEnvelope {
    const now = this.now();
    this.cache = {
      snapshot,
      expiresAtMs: now.getTime() + this.cacheTtlMs,
    };
    return this.okEnvelope(snapshot, now, false);
  }

  peekSnapshot(): AntDigitalSnapshot | null {
    return this.playwrightSnapshot ?? this.cache?.snapshot ?? null;
  }

  /** Drops cached and Playwright snapshots, e.g. after clear credentials or logout. */
  clearSnapshot(): void {
    this.epoch += 1;
    this.cache = null;
    this.playwrightSnapshot = null;
    this.playwrightReceivedAtMs = null;
  }

  async getQuota(options: GetAntDigitalQuotaOptions = {}): Promise<QuotaEnvelope> {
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
    snapshot: AntDigitalSnapshot,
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
    snapshot: AntDigitalSnapshot | null,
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
        code: "ANTDIGITAL_NOT_CONFIGURED",
        message: "尚未配置蚂蚁数科 MaaS 登录 Cookie。",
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
        "ANTDIGITAL_COOKIE_READ_FAILED",
        "无法读取蚂蚁数科 MaaS Cookie 文件，请检查文件权限。",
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
      const snapshot = normalizeAntDigitalSnapshot(raw, checkedAt);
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
          "ANTDIGITAL_AUTH_REQUIRED",
          providerError.message,
          null,
          checkedAt,
        );
      }

      const fallback = this.cache?.snapshot ?? null;
      return this.errorEnvelope(
        "error",
        `ANTDIGITAL_${providerError?.code ?? "UNKNOWN_ERROR"}`,
        providerError?.message ?? "蚂蚁数科 MaaS 额度查询失败，请稍后重试。",
        fallback,
        checkedAt,
      );
    }
  }
}
