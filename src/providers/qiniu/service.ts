import { ProviderQuotaService } from "../../core/quota-service.js";
import type { QiniuQuotaFetcher } from "./client.js";
import type { QiniuCookieSource } from "./cookie.js";
import { normalizeQiniuSnapshot } from "./normalize.js";
import type { QiniuSnapshot } from "./types.js";

export interface QiniuServiceOptions {
  cookieSource: QiniuCookieSource;
  fetcher: QiniuQuotaFetcher;
  cacheTtlMs: number;
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export class QiniuService extends ProviderQuotaService<QiniuSnapshot> {
  constructor(options: QiniuServiceOptions) {
    super({
      codePrefix: "QINIU",
      notConfiguredMessage: "尚未配置七牛云登录 Cookie。",
      queryFailedMessage: "七牛云资源包查询失败，请稍后重试。",
      credentialSource: options.cookieSource,
      loadSnapshot: async (cookie, checkedAt) =>
        normalizeQiniuSnapshot(await options.fetcher.fetchQuota(cookie), checkedAt),
      credentialReadFailure: {
        code: "QINIU_COOKIE_READ_FAILED",
        message: "无法读取七牛云 Cookie 文件，请检查文件权限。",
      },
      cacheTtlMs: options.cacheTtlMs,
      ingestStaleAfterMs: options.ingestStaleAfterMs,
      now: options.now,
    });
  }
}
