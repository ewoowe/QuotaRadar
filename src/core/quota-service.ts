import { ProviderError } from "./errors.js";
import {
  readSourceCredential,
  type CredentialSourceLike,
} from "./credential-source.js";
import type {
  ProviderSnapshotBase,
  QuotaEnvelope,
} from "./types.js";

export interface GetQuotaOptions {
  force?: boolean;
}

export interface ProviderQuotaServiceOptions<
  TSnapshot extends ProviderSnapshotBase = ProviderSnapshotBase,
> {
  codePrefix: string;
  notConfiguredMessage: string;
  queryFailedMessage?: string;
  credentialSource?: CredentialSourceLike | undefined;
  loadSnapshot?: (credential: string, checkedAt: Date) => Promise<TSnapshot>;
  credentialReadFailure?: {
    code: string;
    message: string;
  };
  cacheTtlMs?: number;
  ingestStaleAfterMs?: number | undefined;
  now?: (() => Date) | undefined;
}

const DEFAULT_INGEST_STALE_MS = 10 * 60_000;
const DEFAULT_CACHE_TTL_MS = 60_000;

/**
 * Generic quota state machine shared by every provider:
 * cache, browser snapshot priority, in-flight de-duplication, auth expiry
 * cleanup and stale fallback. Provider adapters only supply a credential
 * source and a snapshot loader.
 */
export class ProviderQuotaService<
  TSnapshot extends ProviderSnapshotBase = ProviderSnapshotBase,
> {
  private readonly options: ProviderQuotaServiceOptions<TSnapshot>;
  private readonly cacheTtlMs: number;
  private readonly ingestStaleAfterMs: number;
  private readonly now: () => Date;

  private cache: { snapshot: TSnapshot; expiresAtMs: number } | null = null;
  private browserSnapshot: { snapshot: TSnapshot; receivedAtMs: number } | null = null;
  private inFlight: Promise<QuotaEnvelope<TSnapshot>> | null = null;
  private epoch = 0;

  constructor(options: ProviderQuotaServiceOptions<TSnapshot>) {
    this.options = options;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.ingestStaleAfterMs = options.ingestStaleAfterMs ?? DEFAULT_INGEST_STALE_MS;
    this.now = options.now ?? (() => new Date());
  }

  /** Accepts a snapshot collected from the browser/Playwright session. */
  acceptSnapshot(snapshot: TSnapshot): QuotaEnvelope<TSnapshot> {
    const now = this.now();
    this.browserSnapshot = { snapshot, receivedAtMs: now.getTime() };
    return this.okEnvelope(snapshot, now, false);
  }

  /** Alias used by ingested/browser-extension snapshots (takes precedence). */
  acceptIngestedSnapshot(snapshot: TSnapshot): QuotaEnvelope<TSnapshot> {
    this.cache = null;
    return this.acceptSnapshot(snapshot);
  }

  /** Accepts a snapshot collected directly with a saved web-session credential. */
  acceptDirectSnapshot(snapshot: TSnapshot): QuotaEnvelope<TSnapshot> {
    const now = this.now();
    this.cache = {
      snapshot,
      expiresAtMs: now.getTime() + this.cacheTtlMs,
    };
    return this.okEnvelope(snapshot, now, false);
  }

  peekSnapshot(): TSnapshot | null {
    return this.browserSnapshot?.snapshot ?? this.cache?.snapshot ?? null;
  }

  /** Drops cached and browser snapshots, e.g. after clear credentials or logout. */
  clearSnapshot(): void {
    this.epoch += 1;
    this.cache = null;
    this.browserSnapshot = null;
  }

  clearSnapshots(): void {
    this.clearSnapshot();
  }

  async getQuota(options: GetQuotaOptions = {}): Promise<QuotaEnvelope<TSnapshot>> {
    if (this.inFlight) {
      return this.inFlight;
    }

    const now = this.now();
    if (this.browserSnapshot) {
      const ageMs = Math.max(0, now.getTime() - this.browserSnapshot.receivedAtMs);
      return {
        status: "ok",
        snapshot: this.browserSnapshot.snapshot,
        stale: ageMs > this.ingestStaleAfterMs,
        cached: true,
        checkedAt: now.toISOString(),
        error: null,
      };
    }
    if (!options.force && this.cache && now.getTime() < this.cache.expiresAtMs) {
      return this.okEnvelope(this.cache.snapshot, now, true);
    }

    if (!this.options.credentialSource || !this.options.loadSnapshot) {
      return this.notConfiguredEnvelope(now);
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
    snapshot: TSnapshot,
    checkedAt: Date,
    cached: boolean,
  ): QuotaEnvelope<TSnapshot> {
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
    snapshot: TSnapshot | null,
    checkedAt: Date,
  ): QuotaEnvelope<TSnapshot> {
    return {
      status,
      snapshot,
      stale: snapshot !== null,
      cached: false,
      checkedAt: checkedAt.toISOString(),
      error: { code, message },
    };
  }

  private notConfiguredEnvelope(checkedAt: Date): QuotaEnvelope<TSnapshot> {
    return {
      status: "not_configured",
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt: checkedAt.toISOString(),
      error: {
        code: `${this.options.codePrefix}_NOT_CONFIGURED`,
        message: this.options.notConfiguredMessage,
      },
    };
  }

  private async refresh(
    checkedAt: Date,
    epoch: number,
  ): Promise<QuotaEnvelope<TSnapshot>> {
    const source = this.options.credentialSource;
    const loadSnapshot = this.options.loadSnapshot;
    if (!source || !loadSnapshot) {
      return this.notConfiguredEnvelope(checkedAt);
    }

    let credential: string | null;
    try {
      credential = await readSourceCredential(source);
    } catch {
      if (epoch !== this.epoch) {
        return this.notConfiguredEnvelope(checkedAt);
      }
      const failure = this.options.credentialReadFailure;
      return this.errorEnvelope(
        "error",
        failure?.code ?? `${this.options.codePrefix}_COOKIE_READ_FAILED`,
        failure?.message ?? `无法读取 ${this.options.codePrefix} 凭据文件，请检查文件权限。`,
        this.cache?.snapshot ?? null,
        checkedAt,
      );
    }

    if (epoch !== this.epoch) {
      return this.notConfiguredEnvelope(checkedAt);
    }
    if (!credential) {
      return this.notConfiguredEnvelope(checkedAt);
    }

    try {
      const snapshot = await loadSnapshot(credential, checkedAt);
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
        this.cache = null;
        return this.errorEnvelope(
          "auth_required",
          `${this.options.codePrefix}_AUTH_REQUIRED`,
          providerError.message,
          null,
          checkedAt,
        );
      }

      const fallback = this.cache?.snapshot ?? null;
      return this.errorEnvelope(
        "error",
        `${this.options.codePrefix}_${providerError?.code ?? "UNKNOWN_ERROR"}`,
        providerError?.message ??
          this.options.queryFailedMessage ??
          "额度查询失败，请稍后重试。",
        fallback,
        checkedAt,
      );
    }
  }
}
