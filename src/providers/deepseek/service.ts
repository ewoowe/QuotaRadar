import { ProviderQuotaService } from "../../core/quota-service.js";
import type { DeepSeekApiKeySource } from "./api-key.js";
import type { DeepSeekQuotaFetcher } from "./client.js";
import { normalizeDeepSeekBalance } from "./normalize.js";
import type { DeepSeekSnapshot } from "./types.js";

export interface DeepSeekServiceOptions {
  apiKeySource: DeepSeekApiKeySource;
  fetcher: DeepSeekQuotaFetcher;
  cacheTtlMs: number;
  now?: () => Date;
}

export class DeepSeekService extends ProviderQuotaService<DeepSeekSnapshot> {
  constructor(options: DeepSeekServiceOptions) {
    super({
      codePrefix: "DEEPSEEK",
      notConfiguredMessage: "尚未配置 DeepSeek API Key。",
      queryFailedMessage: "DeepSeek 余额查询失败，请稍后重试。",
      credentialSource: options.apiKeySource,
      loadSnapshot: async (apiKey, checkedAt) =>
        normalizeDeepSeekBalance(await options.fetcher.fetchBalance(apiKey), checkedAt),
      credentialReadFailure: {
        code: "DEEPSEEK_KEY_READ_FAILED",
        message: "无法读取 DeepSeek API Key 文件，请检查文件权限。",
      },
      cacheTtlMs: options.cacheTtlMs,
      now: options.now,
    });
  }
}
