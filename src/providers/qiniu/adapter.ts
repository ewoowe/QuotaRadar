import type { ProviderManifest } from "../contracts.js";
import { QiniuClient } from "./client.js";
import {
  looksLikeSetCookieHeader,
  normalizeQiniuCookie,
  QiniuCookieSource,
} from "./cookie.js";
import { QiniuPlaywrightCollector } from "./playwright.js";
import { QiniuService } from "./service.js";

export const qiniuManifest: ProviderManifest = {
  id: "qiniu",
  label: "七牛云",
  config: {
    id: "qiniu",
    profileDir: { env: "QINIU_PROFILE_DIR", defaultPath: ".secrets/qiniu-profile" },
    credential: {
      kind: "cookie",
      env: "QINIU_COOKIE",
      fileEnv: "QINIU_COOKIE_FILE",
      defaultFile: ".secrets/qiniu.cookie",
    },
  },
  quotaPaths: ["/api/qiniu/quota"],
  refresh: { path: "/api/qiniu/refresh", mode: "cookie-or-browser" },
  credential: {
    path: "/api/qiniu/cookie",
    kind: "cookie",
    bodyLimit: 1_000_000,
    emptyError: {
      code: "QINIU_COOKIE_EMPTY",
      message: "请在输入框粘贴七牛云控制台的完整 Cookie 请求头。",
    },
    validate: (raw) => {
      if (looksLikeSetCookieHeader(raw)) {
        return {
          ok: false,
          code: "QINIU_COOKIE_INVALID",
          message:
            "复制的是 Set-Cookie 响应头（含 expires / domain / path 等属性），不是 Request Headers 里的完整 Cookie，请重新复制。",
        };
      }
      const header = normalizeQiniuCookie(raw);
      if (!header) {
        return {
          ok: false,
          code: "QINIU_COOKIE_INVALID",
          message:
            "Cookie 中没有有效的 key=value 登录态，请从 portal.qiniu.com 的接口请求头复制完整 Cookie。",
        };
      }
      return { ok: true, value: header };
    },
    saveMode: "browser-sync-fallback",
    writeFailed: {
      code: "QINIU_COOKIE_WRITE_FAILED",
      message: "写入七牛云 Cookie 文件失败。",
    },
  },
  browser: {
    loginStartErrorCode: "QINIU_PLAYWRIGHT_LOGIN_START_FAILED",
    loginStartFallbackMessage: "启动七牛云 Playwright 登录失败。",
    resetClearsCredential: true,
  },
  createRuntime: (context) => {
    const cookieSource = new QiniuCookieSource({
      file: context.providerConfig.credentialFile!,
      cookie: context.providerConfig.credentialEnv,
    });
    const client = new QiniuClient();
    const service = new QiniuService({
      cookieSource,
      fetcher: client,
      cacheTtlMs: context.cacheTtlMs,
      ingestStaleAfterMs: context.ingestStaleAfterMs,
    });
    const browser = new QiniuPlaywrightCollector({
      profileDir: context.providerConfig.profileDir!,
      headless: context.settings.headless,
      channel: context.settings.channel,
      executablePath: context.settings.executablePath,
      pollIntervalMs: context.settings.pollMs,
      loginTimeoutMs: context.settings.loginTimeoutMs,
      qiniuService: service,
      fetcher: client,
      cookieSource,
    });
    return { service, browser, credentialSource: cookieSource };
  },
};
