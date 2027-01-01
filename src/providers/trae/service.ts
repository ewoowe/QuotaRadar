import { ProviderQuotaService } from "../../core/quota-service.js";
import type { TraeSnapshot } from "./types.js";

export interface TraeServiceOptions {
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export class TraeService extends ProviderQuotaService<TraeSnapshot> {
  constructor(options: TraeServiceOptions = {}) {
    super({
      codePrefix: "TRAE",
      notConfiguredMessage: "尚未登录 Trae，请在 Trae 标签页扫码登录。",
      ingestStaleAfterMs: options.ingestStaleAfterMs,
      now: options.now,
    });
  }
}
