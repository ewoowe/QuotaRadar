import { ProviderQuotaService } from "../../core/quota-service.js";
import type { ArkQuotaFetcher } from "./client.js";
import type { ArkCookieSource } from "./cookie.js";
import { normalizeArkSnapshot } from "./normalize.js";
import type { ArkSnapshot } from "./types.js";

export interface ArkServiceOptions {
  cookieSource: ArkCookieSource;
  fetcher: ArkQuotaFetcher;
  cacheTtlMs: number;
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export class ArkService extends ProviderQuotaService<ArkSnapshot> {
  constructor(options: ArkServiceOptions) {
    super({
      codePrefix: "ARK",
      notConfiguredMessage: "尚未配置火山方舟 登录 Cookie。",
      queryFailedMessage: "火山方舟 额度查询失败，请稍后重试。",
      credentialSource: options.cookieSource,
      loadSnapshot: async (cookie, checkedAt) =>
        normalizeArkSnapshot(await options.fetcher.fetchQuota(cookie), checkedAt),
      credentialReadFailure: {
        code: "ARK_COOKIE_READ_FAILED",
        message: "无法读取火山方舟 Cookie 文件，请检查文件权限。",
      },
      cacheTtlMs: options.cacheTtlMs,
      ingestStaleAfterMs: options.ingestStaleAfterMs,
      now: options.now,
    });
  }
}
