import type { ProviderManifest } from "../contracts.js";
import { DeepSeekApiKeySource, normalizeDeepSeekApiKey } from "./api-key.js";
import { DeepSeekClient } from "./client.js";
import { DeepSeekService } from "./service.js";

export const deepseekManifest: ProviderManifest = {
  id: "deepseek",
  label: "DeepSeek",
  config: {
    id: "deepseek",
    credential: {
      kind: "apiKey",
      env: "DEEPSEEK_API_KEY",
      fileEnv: "DEEPSEEK_API_KEY_FILE",
      defaultFile: ".secrets/deepseek.api_key",
    },
  },
  quotaPaths: ["/api/deepseek/quota"],
  refresh: { path: "/api/deepseek/refresh", mode: "direct" },
  credential: {
    path: "/api/deepseek/key",
    kind: "apiKey",
    bodyLimit: 64 * 1024,
    emptyError: {
      code: "DEEPSEEK_KEY_EMPTY",
      message: "请在输入框粘贴 DeepSeek API Key。",
    },
    validate: (raw) => {
      const key = normalizeDeepSeekApiKey(raw);
      if (!key) {
        return {
          ok: false,
          code: "DEEPSEEK_KEY_INVALID",
          message:
            "API Key 格式不正确：请粘贴 sk-...（也支持 Authorization: Bearer sk-...）。",
        };
      }
      return { ok: true, value: key };
    },
    saveMode: "direct",
    writeFailed: {
      code: "DEEPSEEK_KEY_WRITE_FAILED",
      message: "写入 DeepSeek API Key 文件失败。",
    },
  },
  createRuntime: (context) => {
    const apiKeySource = new DeepSeekApiKeySource({
      file: context.providerConfig.credentialFile!,
      apiKey: context.providerConfig.credentialEnv,
    });
    const service = new DeepSeekService({
      apiKeySource,
      fetcher: new DeepSeekClient(),
      cacheTtlMs: context.cacheTtlMs,
    });
    return { service, credentialSource: apiKeySource };
  },
};
