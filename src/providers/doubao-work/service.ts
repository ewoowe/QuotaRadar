import { ProviderQuotaService } from "../../core/quota-service.js";
import type { DoubaoWorkSnapshot } from "./types.js";

export interface DoubaoWorkServiceOptions {
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export class DoubaoWorkService extends ProviderQuotaService<DoubaoWorkSnapshot> {
  constructor(options: DoubaoWorkServiceOptions = {}) {
    super({
      codePrefix: "DOUBAO_WORK",
      notConfiguredMessage: "尚未登录豆包工作，请在豆包工作标签页扫码登录。",
      ingestStaleAfterMs: options.ingestStaleAfterMs,
      now: options.now,
    });
  }
}
