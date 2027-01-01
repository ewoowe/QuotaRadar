import { ProviderQuotaService } from "../../core/quota-service.js";
import type { QoderSnapshot } from "./types.js";

export interface QoderServiceOptions {
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export class QoderService extends ProviderQuotaService<QoderSnapshot> {
  constructor(options: QoderServiceOptions = {}) {
    super({
      codePrefix: "QODER",
      notConfiguredMessage: "尚未登录 Qoder CN，请在 Qoder 标签页扫码登录。",
      ingestStaleAfterMs: options.ingestStaleAfterMs,
      now: options.now,
    });
  }
}
