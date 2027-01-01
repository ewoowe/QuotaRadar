import { ProviderQuotaService } from "../../core/quota-service.js";
import type { CredentialSourceLike } from "../../core/credential-source.js";
import type { QuotaFetcher } from "./client.js";
import type { WorkBuddySnapshot } from "./types.js";

export interface QuotaServiceOptions {
  cookieSource: CredentialSourceLike;
  fetcher: QuotaFetcher;
  cacheTtlMs: number;
  ingestStaleAfterMs?: number;
  now?: () => Date;
}

export class QuotaService extends ProviderQuotaService<WorkBuddySnapshot> {
  constructor(options: QuotaServiceOptions) {
    super({
      codePrefix: "WORKBUDDY",
      notConfiguredMessage:
        "尚未配置 WorkBuddy 数据源，可使用 Playwright 扫码登录或粘贴登录 Cookie。",
      queryFailedMessage: "WorkBuddy 额度查询失败，请稍后重试。",
      credentialSource: options.cookieSource,
      loadSnapshot: (cookie) => options.fetcher.fetchQuota(cookie),
      credentialReadFailure: {
        code: "WORKBUDDY_COOKIE_READ_FAILED",
        message: "无法读取 WorkBuddy 登录 Cookie 文件，请检查文件权限。",
      },
      cacheTtlMs: options.cacheTtlMs,
      ingestStaleAfterMs: options.ingestStaleAfterMs,
      now: options.now,
    });
  }
}
