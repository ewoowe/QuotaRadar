import type { LoomySnapshot, QuotaEnvelope } from "../core/types.js";

export interface LoomyServiceOptions {
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

const DEFAULT_INGEST_STALE_MS = 10 * 60_000;

export class LoomyService {
  private readonly ingestStaleAfterMs: number;
  private readonly now: () => Date;
  private snapshot: LoomySnapshot | null = null;
  private receivedAtMs: number | null = null;

  constructor(options: LoomyServiceOptions = {}) {
    this.ingestStaleAfterMs = options.ingestStaleAfterMs ?? DEFAULT_INGEST_STALE_MS;
    this.now = options.now ?? (() => new Date());
  }

  acceptSnapshot(snapshot: LoomySnapshot): QuotaEnvelope {
    const now = this.now();
    this.snapshot = snapshot;
    this.receivedAtMs = now.getTime();
    return {
      status: "ok",
      snapshot,
      stale: false,
      cached: false,
      checkedAt: now.toISOString(),
      error: null,
    };
  }

  peekSnapshot(): LoomySnapshot | null {
    return this.snapshot;
  }

  /** Drops the current snapshot, e.g. after logout, invalid credentials or clear. */
  clearSnapshot(): void {
    this.snapshot = null;
    this.receivedAtMs = null;
  }

  getQuota(): QuotaEnvelope {
    const now = this.now();
    if (!this.snapshot || this.receivedAtMs === null) {
      return {
        status: "not_configured",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt: now.toISOString(),
        error: {
          code: "LOOMY_NOT_CONFIGURED",
          message: "尚未登录 Loomy，请在 Loomy 标签页粘贴 Cookie 或启动 Playwright 登录。",
        },
      };
    }

    const ageMs = Math.max(0, now.getTime() - this.receivedAtMs);
    return {
      status: "ok",
      snapshot: this.snapshot,
      stale: ageMs > this.ingestStaleAfterMs,
      cached: true,
      checkedAt: now.toISOString(),
      error: null,
    };
  }
}
