import type { ProviderManifest } from "../contracts.js";
import { WorkBuddyClient } from "./client.js";
import {
  hasWorkBuddySessionCookie,
  looksLikeSetCookieHeader,
  normalizeCookieHeader,
  WorkBuddyCookieSource,
} from "./cookie.js";
import { PlaywrightWorkBuddyCollector } from "./playwright.js";
import { registerWorkBuddyRoutes } from "./routes.js";
import { QuotaService } from "./service.js";

export const workbuddyManifest: ProviderManifest = {
  id: "workbuddy",
  label: "WorkBuddy",
  config: {
    id: "workbuddy",
    profileDir: { env: "WORKBUDDY_PROFILE_DIR", defaultPath: ".secrets/workbuddy-profile" },
    credential: {
      kind: "cookie",
      env: "WORKBUDDY_COOKIE",
      fileEnv: "WORKBUDDY_COOKIE_FILE",
      defaultFile: ".secrets/workbuddy.cookie",
    },
  },
  quotaPaths: ["/api/quota"],
  refresh: { path: "/api/quota/refresh", mode: "direct" },
  credential: {
    path: "/api/workbuddy/cookie",
    kind: "cookie",
    bodyLimit: 1_000_000,
    emptyError: {
      code: "WORKBUDDY_COOKIE_EMPTY",
      message: "请在输入框粘贴完整的 WorkBuddy Cookie 请求头。",
    },
    validate: (raw) => {
      if (looksLikeSetCookieHeader(raw)) {
        return {
          ok: false,
          code: "WORKBUDDY_COOKIE_INVALID",
          message:
            "复制的是 Set-Cookie 响应头（含 expires / domain 等），不是 Request Headers 里的完整 Cookie，请重新复制。",
        };
      }
      const header = normalizeCookieHeader(raw);
      if (!header || !hasWorkBuddySessionCookie(header)) {
        return {
          ok: false,
          code: "WORKBUDDY_COOKIE_INVALID",
          message:
            "Cookie 中没有登录态（session / session_2），请从返回 200 的 get-user-resource-summary 请求复制完整 Cookie。",
        };
      }
      return { ok: true, value: header };
    },
    saveMode: "reset-browser-direct",
    writeFailed: {
      code: "WORKBUDDY_COOKIE_WRITE_FAILED",
      message: "写入 WorkBuddy Cookie 文件失败。",
    },
  },
  browser: {
    loginStartErrorCode: "PLAYWRIGHT_LOGIN_START_FAILED",
    loginStartFallbackMessage: "启动 Playwright 登录失败。",
  },
  createRuntime: (context) => {
    const cookieFile = context.providerConfig.credentialFile!;
    const cookieSource = new WorkBuddyCookieSource({
      file: cookieFile,
      cookie: context.providerConfig.credentialEnv,
    });
    const client = new WorkBuddyClient();
    const service = new QuotaService({
      cookieSource,
      fetcher: client,
      cacheTtlMs: context.cacheTtlMs,
      ingestStaleAfterMs: context.ingestStaleAfterMs,
    });
    const browser = new PlaywrightWorkBuddyCollector({
      profileDir: context.providerConfig.profileDir!,
      headless: context.settings.headless,
      channel: context.settings.channel,
      executablePath: context.settings.executablePath,
      pollIntervalMs: context.settings.pollMs,
      loginTimeoutMs: context.settings.loginTimeoutMs,
      quotaService: service,
    });
    return { service, browser, credentialSource: cookieSource };
  },
  registerExtraRoutes: registerWorkBuddyRoutes,
};

