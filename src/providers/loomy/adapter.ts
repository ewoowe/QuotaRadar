import type { ProviderManifest } from "../contracts.js";
import { LoomyDirectClient } from "./client.js";
import {
  hasLoomyCookie,
  looksLikeSetCookieHeader,
  LoomyCookieSource,
  normalizeLoomyCookie,
} from "./cookie.js";
import { LoomyPlaywrightCollector } from "./playwright.js";
import { LoomyService } from "./service.js";

export const loomyManifest: ProviderManifest = {
  id: "loomy",
  label: "Loomy",
  config: {
    id: "loomy",
    profileDir: { env: "LOOMY_PROFILE_DIR", defaultPath: ".secrets/loomy-profile" },
    credential: {
      kind: "cookie",
      env: "LOOMY_COOKIE",
      fileEnv: "LOOMY_COOKIE_FILE",
      defaultFile: ".secrets/loomy.cookie",
    },
  },
  quotaPaths: ["/api/loomy/quota"],
  credential: {
    path: "/api/loomy/cookie",
    kind: "cookie",
    bodyLimit: 1_000_000,
    emptyError: {
      code: "LOOMY_COOKIE_EMPTY",
      message: "请在输入框粘贴完整的 Cookie 请求头。",
    },
    validate: (raw) => {
      if (looksLikeSetCookieHeader(raw)) {
        return {
          ok: false,
          code: "LOOMY_COOKIE_INVALID",
          message:
            "复制的是 Set-Cookie 响应头（含 expires / domain 等），不是 Request Headers 里的完整 Cookie，请重新复制。",
        };
      }
      const header = normalizeLoomyCookie(raw);
      if (!header || !hasLoomyCookie(header)) {
        return {
          ok: false,
          code: "LOOMY_COOKIE_INVALID",
          message:
            "Cookie 中缺少登录态 loomy_web_session，请从 loomy.xunfei.cn 已登录请求复制完整 Cookie。",
        };
      }
      return { ok: true, value: header };
    },
    saveMode: "browser-sync",
    writeFailed: {
      code: "LOOMY_COOKIE_WRITE_FAILED",
      message: "写入 Loomy Cookie 文件失败。",
    },
  },
  browser: {
    loginStartErrorCode: "LOOMY_PLAYWRIGHT_LOGIN_START_FAILED",
    loginStartFallbackMessage: "启动 Loomy Playwright 登录失败。",
  },
  createRuntime: (context) => {
    const cookieSource = new LoomyCookieSource({
      file: context.providerConfig.credentialFile!,
      cookie: context.providerConfig.credentialEnv,
    });
    const service = new LoomyService({
      ingestStaleAfterMs: context.ingestStaleAfterMs,
    });
    const browser = new LoomyPlaywrightCollector({
      profileDir: context.providerConfig.profileDir!,
      headless: context.settings.headless,
      channel: context.settings.channel,
      executablePath: context.settings.executablePath,
      pollIntervalMs: context.settings.pollMs,
      loginTimeoutMs: context.settings.loginTimeoutMs,
      loomyService: service,
      cookieSource,
      directClient: new LoomyDirectClient({ getCookie: () => cookieSource.getCookie() }),
    });
    return { service, browser, credentialSource: cookieSource };
  },
};
