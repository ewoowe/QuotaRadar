import type { ProviderManifest } from "../contracts.js";
import { normalizeCookieHeader } from "../workbuddy/cookie.js";
import { DoubaoWorkDirectClient } from "./client.js";
import {
  DoubaoWorkCookieSource,
  hasDoubaoSessionCookie,
  looksLikeSetCookieHeader,
} from "./cookie.js";
import { DoubaoWorkPlaywrightCollector } from "./playwright.js";
import { DoubaoWorkService } from "./service.js";

export const doubaoWorkManifest: ProviderManifest = {
  id: "doubao-work",
  label: "豆包工作",
  config: {
    id: "doubao-work",
    profileDir: {
      env: "DOUBAO_WORK_PROFILE_DIR",
      defaultPath: ".secrets/doubao-work-profile",
    },
    credential: {
      kind: "cookie",
      env: "DOUBAO_WORK_COOKIE",
      fileEnv: "DOUBAO_WORK_COOKIE_FILE",
      defaultFile: ".secrets/doubao-work.cookie",
    },
    headlessEnv: "DOUBAO_WORK_HEADLESS",
  },
  quotaPaths: ["/api/doubao-work/quota"],
  credential: {
    path: "/api/doubao-work/cookie",
    kind: "cookie",
    bodyLimit: 1_000_000,
    emptyError: {
      code: "DOUBAO_WORK_COOKIE_EMPTY",
      message: "请在输入框粘贴完整的 Cookie 请求头。",
    },
    validate: (raw) => {
      if (looksLikeSetCookieHeader(raw)) {
        return {
          ok: false,
          code: "DOUBAO_WORK_COOKIE_INVALID",
          message:
            "复制的是 Set-Cookie 响应头（如 msToken），不是 Request Headers 里的完整 Cookie，请重新复制。",
        };
      }
      const header = normalizeCookieHeader(raw);
      if (!header || !hasDoubaoSessionCookie(header)) {
        return {
          ok: false,
          code: "DOUBAO_WORK_COOKIE_INVALID",
          message:
            "Cookie 中缺少登录态（sessionid / sessionid_ss / sid_tt / sid_guard），请从 www.doubao.com 返回 200 的请求复制完整 Cookie。",
        };
      }
      return { ok: true, value: header };
    },
    saveMode: "browser-sync",
    writeFailed: {
      code: "DOUBAO_WORK_COOKIE_WRITE_FAILED",
      message: "写入豆包工作 Cookie 文件失败。",
    },
  },
  browser: {
    loginStartErrorCode: "DOUBAO_WORK_PLAYWRIGHT_LOGIN_START_FAILED",
    loginStartFallbackMessage: "启动豆包工作 Playwright 登录失败。",
  },
  createRuntime: (context) => {
    const cookieSource = new DoubaoWorkCookieSource({
      file: context.providerConfig.credentialFile!,
      cookie: context.providerConfig.credentialEnv,
    });
    const service = new DoubaoWorkService({
      ingestStaleAfterMs: context.ingestStaleAfterMs,
    });
    const directClient = new DoubaoWorkDirectClient({
      getCookie: () => cookieSource.getCookie(),
    });
    const browser = new DoubaoWorkPlaywrightCollector({
      profileDir: context.providerConfig.profileDir!,
      headless: context.providerConfig.headless ?? context.settings.headless,
      channel: context.settings.channel,
      executablePath: context.settings.executablePath,
      pollIntervalMs: context.settings.pollMs,
      loginTimeoutMs: context.settings.loginTimeoutMs,
      doubaoWorkService: service,
      cookieSource,
      directClient,
      fallbackProfileDir: context.providerConfigs.trae?.profileDir,
    });
    return { service, browser, credentialSource: cookieSource };
  },
};
