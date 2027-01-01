import type { QuotaEnvelope, TraeSnapshot } from "../core/types.js";

export interface TraeServiceOptions {
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

const DEFAULT_INGEST_STALE_MS = 10 * 60_000;

export class TraeService {
  private readonly ingestStaleAfterMs: number;
  private readonly now: () => Date;
  private snapshot: TraeSnapshot | null = null;
  private receivedAtMs: number | null = null;

  constructor(options: TraeServiceOptions = {}) {
    this.ingestStaleAfterMs = options.ingestStaleAfterMs ?? DEFAULT_INGEST_STALE_MS;
    this.now = options.now ?? (() => new Date());
  }

  acceptSnapshot(snapshot: TraeSnapshot): QuotaEnvelope {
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

  peekSnapshot(): TraeSnapshot | null {
    return this.snapshot;
  }

  /** Drops the current snapshot, e.g. after logout, invalid session or clear. */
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
          code: "TRAE_NOT_CONFIGURED",
          message: "尚未登录 Trae，请在 Trae 标签页扫码登录。",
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
