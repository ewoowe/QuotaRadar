import type { ProviderManifest } from "../contracts.js";
import { ArkClient } from "./client.js";
import {
  ArkCookieSource,
  findArkCsrfToken,
  looksLikeSetCookieHeader,
  normalizeArkCookie,
} from "./cookie.js";
import { ArkPlaywrightCollector } from "./playwright.js";
import { ArkService } from "./service.js";

export const arkManifest: ProviderManifest = {
  id: "ark",
  label: "火山方舟",
  config: {
    id: "ark",
    profileDir: { env: "ARK_PROFILE_DIR", defaultPath: ".secrets/ark-profile" },
    credential: {
      kind: "cookie",
      env: "ARK_COOKIE",
      fileEnv: "ARK_COOKIE_FILE",
      defaultFile: ".secrets/ark.cookie",
    },
  },
  quotaPaths: ["/api/ark/quota"],
  refresh: { path: "/api/ark/refresh", mode: "cookie-or-browser" },
  credential: {
    path: "/api/ark/cookie",
    kind: "cookie",
    bodyLimit: 1_000_000,
    emptyError: {
      code: "ARK_COOKIE_EMPTY",
      message: "请在输入框粘贴火山方舟控制台的完整 Cookie 请求头。",
    },
    validate: (raw) => {
      if (looksLikeSetCookieHeader(raw)) {
        return {
          ok: false,
          code: "ARK_COOKIE_INVALID",
          message:
            "复制的是 Set-Cookie 响应头（含 expires / domain / path 等属性），不是 Request Headers 里的完整 Cookie，请重新复制。",
        };
      }
      const header = normalizeArkCookie(raw);
      if (!header) {
        return {
          ok: false,
          code: "ARK_COOKIE_INVALID",
          message:
            "Cookie 中没有有效的 key=value 登录态，请从 console.volcengine.com 的接口请求头复制完整 Cookie（需包含 csrfToken）。",
        };
      }
      if (!findArkCsrfToken(header)) {
        return {
          ok: false,
          code: "ARK_COOKIE_INVALID",
          message:
            "Cookie 中缺少 csrfToken，请从已登录的 console.volcengine.com 接口请求头复制完整 Cookie（需包含 csrfToken）。",
        };
      }
      return { ok: true, value: header };
    },
    saveMode: "browser-sync-fallback",
    writeFailed: {
      code: "ARK_COOKIE_WRITE_FAILED",
      message: "写入火山方舟 Cookie 文件失败。",
    },
  },
  browser: {
    loginStartErrorCode: "ARK_PLAYWRIGHT_LOGIN_START_FAILED",
    loginStartFallbackMessage: "启动火山方舟 Playwright 登录失败。",
    resetClearsCredential: true,
  },
  createRuntime: (context) => {
    const cookieSource = new ArkCookieSource({
      file: context.providerConfig.credentialFile!,
      cookie: context.providerConfig.credentialEnv,
    });
    const client = new ArkClient();
    const service = new ArkService({
      cookieSource,
      fetcher: client,
      cacheTtlMs: context.cacheTtlMs,
      ingestStaleAfterMs: context.ingestStaleAfterMs,
    });
    const browser = new ArkPlaywrightCollector({
      profileDir: context.providerConfig.profileDir!,
      headless: context.settings.headless,
      channel: context.settings.channel,
      executablePath: context.settings.executablePath,
      pollIntervalMs: context.settings.pollMs,
      loginTimeoutMs: context.settings.loginTimeoutMs,
      arkService: service,
      fetcher: client,
      cookieSource,
    });
    return { service, browser, credentialSource: cookieSource };
  },
};
