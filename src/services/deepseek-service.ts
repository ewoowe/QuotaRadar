import { ProviderError } from "../core/errors.js";
import type { DeepSeekSnapshot, QuotaEnvelope } from "../core/types.js";
import type { DeepSeekApiKeySource } from "../providers/deepseek/api-key.js";
import type { DeepSeekQuotaFetcher } from "../providers/deepseek/client.js";
import { normalizeDeepSeekBalance } from "../providers/deepseek/normalize.js";

export interface DeepSeekServiceOptions {
  apiKeySource: DeepSeekApiKeySource;
  fetcher: DeepSeekQuotaFetcher;
  cacheTtlMs: number;
  now?: () => Date;
}

export interface GetDeepSeekQuotaOptions {
  force?: boolean;
}

export class DeepSeekService {
  private readonly apiKeySource: DeepSeekApiKeySource;
  private readonly fetcher: DeepSeekQuotaFetcher;
  private readonly cacheTtlMs: number;
  private readonly now: () => Date;

  private cache: { snapshot: DeepSeekSnapshot; expiresAtMs: number } | null = null;
  private inFlight: Promise<QuotaEnvelope> | null = null;
  private epoch = 0;

  constructor(options: DeepSeekServiceOptions) {
    this.apiKeySource = options.apiKeySource;
    this.fetcher = options.fetcher;
    this.cacheTtlMs = options.cacheTtlMs;
    this.now = options.now ?? (() => new Date());
  }

  /** Drops the cached balance, e.g. after the user clears credentials. */
  clearSnapshot(): void {
    this.epoch += 1;
    this.cache = null;
  }

  async getQuota(options: GetDeepSeekQuotaOptions = {}): Promise<QuotaEnvelope> {
    if (this.inFlight) {
      return this.inFlight;
    }

    const now = this.now();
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
    snapshot: DeepSeekSnapshot,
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
    snapshot: DeepSeekSnapshot | null,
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
        code: "DEEPSEEK_NOT_CONFIGURED",
        message: "尚未配置 DeepSeek API Key。",
      },
    };
  }

  private async refresh(checkedAt: Date, epoch: number): Promise<QuotaEnvelope> {
    let apiKey: string | null;
    try {
      apiKey = await this.apiKeySource.getApiKey();
    } catch {
      if (epoch !== this.epoch) {
        return this.notConfiguredEnvelope(checkedAt);
      }
      return this.errorEnvelope(
        "error",
        "DEEPSEEK_KEY_READ_FAILED",
        "无法读取 DeepSeek API Key 文件，请检查文件权限。",
        this.cache?.snapshot ?? null,
        checkedAt,
      );
    }

    if (epoch !== this.epoch) {
      return this.notConfiguredEnvelope(checkedAt);
    }

    if (!apiKey) {
      return this.notConfiguredEnvelope(checkedAt);
    }

    try {
      const raw = await this.fetcher.fetchBalance(apiKey);
      if (epoch !== this.epoch) {
        return this.notConfiguredEnvelope(checkedAt);
      }
      const snapshot = normalizeDeepSeekBalance(raw, checkedAt);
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
          "DEEPSEEK_AUTH_REQUIRED",
          providerError.message,
          null,
          checkedAt,
        );
      }

      const fallback = this.cache?.snapshot ?? null;
      return this.errorEnvelope(
        "error",
        `DEEPSEEK_${providerError?.code ?? "UNKNOWN_ERROR"}`,
        providerError?.message ?? "DeepSeek 余额查询失败，请稍后重试。",
        fallback,
        checkedAt,
      );
    }
  }
}
