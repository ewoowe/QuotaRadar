import type { QoderSnapshot, QuotaEnvelope } from "../core/types.js";

export interface QoderServiceOptions {
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

const DEFAULT_INGEST_STALE_MS = 10 * 60_000;

export class QoderService {
  private readonly ingestStaleAfterMs: number;
  private readonly now: () => Date;
  private snapshot: QoderSnapshot | null = null;
  private receivedAtMs: number | null = null;

  constructor(options: QoderServiceOptions = {}) {
    this.ingestStaleAfterMs = options.ingestStaleAfterMs ?? DEFAULT_INGEST_STALE_MS;
    this.now = options.now ?? (() => new Date());
  }

  acceptSnapshot(snapshot: QoderSnapshot): QuotaEnvelope {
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

  peekSnapshot(): QoderSnapshot | null {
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
          code: "QODER_NOT_CONFIGURED",
          message: "尚未登录 Qoder CN，请在 Qoder 标签页扫码登录。",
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
