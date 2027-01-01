import { ProviderQuotaService } from "../../core/quota-service.js";
import type { LoomySnapshot } from "./types.js";

export interface LoomyServiceOptions {
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export class LoomyService extends ProviderQuotaService<LoomySnapshot> {
  constructor(options: LoomyServiceOptions = {}) {
    super({
      codePrefix: "LOOMY",
      notConfiguredMessage: "尚未登录 Loomy，请在 Loomy 标签页粘贴 Cookie 或启动 Playwright 登录。",
      ingestStaleAfterMs: options.ingestStaleAfterMs,
      now: options.now,
    });
  }
}
