import { normalizeCookieHeader } from "../workbuddy/cookie.js";
import { QoderDirectClient } from "./client.js";
import {
  hasQoderCookie,
  looksLikeSetCookieHeader,
  QoderCookieSource,
} from "./cookie.js";
import { QoderPlaywrightCollector } from "./playwright.js";
import { QoderService } from "./service.js";
import type { ProviderManifest } from "../contracts.js";

export const qoderManifest: ProviderManifest = {
  id: "qoder",
  label: "Qoder CN",
  config: {
    id: "qoder",
    profileDir: { env: "QODER_PROFILE_DIR", defaultPath: ".secrets/qoder-profile" },
    credential: {
      kind: "cookie",
      env: "QODER_COOKIE",
      fileEnv: "QODER_COOKIE_FILE",
      defaultFile: ".secrets/qoder.cookie",
    },
  },
  quotaPaths: ["/api/qoder/quota"],
  credential: {
    path: "/api/qoder/cookie",
    kind: "cookie",
    bodyLimit: 1_000_000,
    emptyError: {
      code: "QODER_COOKIE_EMPTY",
      message: "请在输入框粘贴完整的 Cookie 请求头。",
    },
    validate: (raw) => {
      if (looksLikeSetCookieHeader(raw)) {
        return {
          ok: false,
          code: "QODER_COOKIE_INVALID",
          message:
            "复制的是 Set-Cookie 响应头（含 expires / domain 等），不是 Request Headers 里的完整 Cookie，请重新复制。",
        };
      }
      const header = normalizeCookieHeader(raw);
      if (!header || !hasQoderCookie(header)) {
        return {
          ok: false,
          code: "QODER_COOKIE_INVALID",
          message:
            "Cookie 中没有有效的键值对，请确认复制的是 qoder.com.cn 请求头里的完整 Cookie。",
        };
      }
      return { ok: true, value: header };
    },
    saveMode: "browser-sync",
    writeFailed: {
      code: "QODER_COOKIE_WRITE_FAILED",
      message: "写入 Qoder Cookie 文件失败。",
    },
  },
  browser: {
    loginStartErrorCode: "QODER_PLAYWRIGHT_LOGIN_START_FAILED",
    loginStartFallbackMessage: "启动 Qoder CN Playwright 登录失败。",
  },
  createRuntime: (context) => {
    const cookieSource = new QoderCookieSource({
      file: context.providerConfig.credentialFile!,
      cookie: context.providerConfig.credentialEnv,
    });
    const service = new QoderService({
      ingestStaleAfterMs: context.ingestStaleAfterMs,
    });
    const browser = new QoderPlaywrightCollector({
      profileDir: context.providerConfig.profileDir!,
      headless: context.settings.headless,
      channel: context.settings.channel,
      executablePath: context.settings.executablePath,
      pollIntervalMs: context.settings.pollMs,
      loginTimeoutMs: context.settings.loginTimeoutMs,
      qoderService: service,
      cookieSource,
      directClient: new QoderDirectClient({ getCookie: () => cookieSource.getCookie() }),
    });
    return { service, browser, credentialSource: cookieSource };
  },
};
