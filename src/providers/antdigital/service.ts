import { ProviderQuotaService } from "../../core/quota-service.js";
import type { AntDigitalQuotaFetcher } from "./client.js";
import type { AntDigitalCookieSource } from "./cookie.js";
import { normalizeAntDigitalSnapshot } from "./normalize.js";
import type { AntDigitalSnapshot } from "./types.js";

export interface AntDigitalServiceOptions {
  cookieSource: AntDigitalCookieSource;
  fetcher: AntDigitalQuotaFetcher;
  cacheTtlMs: number;
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export class AntDigitalService extends ProviderQuotaService<AntDigitalSnapshot> {
  constructor(options: AntDigitalServiceOptions) {
    super({
      codePrefix: "ANTDIGITAL",
      notConfiguredMessage: "尚未配置蚂蚁数科 MaaS 登录 Cookie。",
      queryFailedMessage: "蚂蚁数科 MaaS 额度查询失败，请稍后重试。",
      credentialSource: options.cookieSource,
      loadSnapshot: async (cookie, checkedAt) =>
        normalizeAntDigitalSnapshot(await options.fetcher.fetchQuota(cookie), checkedAt),
      credentialReadFailure: {
        code: "ANTDIGITAL_COOKIE_READ_FAILED",
        message: "无法读取蚂蚁数科 MaaS Cookie 文件，请检查文件权限。",
      },
      cacheTtlMs: options.cacheTtlMs,
      ingestStaleAfterMs: options.ingestStaleAfterMs,
      now: options.now,
    });
  }
}
