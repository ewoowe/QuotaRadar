import type { ProviderManifest } from "../contracts.js";
import { AntDigitalClient } from "./client.js";
import {
  AntDigitalCookieSource,
  looksLikeSetCookieHeader,
  normalizeAntDigitalCookie,
} from "./cookie.js";
import { AntDigitalPlaywrightCollector } from "./playwright.js";
import { AntDigitalService } from "./service.js";

export const antdigitalManifest: ProviderManifest = {
  id: "antdigital",
  label: "蚂蚁数科 MaaS",
  config: {
    id: "antdigital",
    profileDir: {
      env: "ANTDIGITAL_PROFILE_DIR",
      defaultPath: ".secrets/antdigital-profile",
    },
    credential: {
      kind: "cookie",
      env: "ANTDIGITAL_COOKIE",
      fileEnv: "ANTDIGITAL_COOKIE_FILE",
      defaultFile: ".secrets/antdigital.cookie",
    },
  },
  quotaPaths: ["/api/antdigital/quota"],
  refresh: { path: "/api/antdigital/refresh", mode: "cookie-or-browser" },
  credential: {
    path: "/api/antdigital/cookie",
    kind: "cookie",
    bodyLimit: 1_000_000,
    emptyError: {
      code: "ANTDIGITAL_COOKIE_EMPTY",
      message: "请在输入框粘贴蚂蚁数科 MaaS 的完整 Cookie 请求头。",
    },
    validate: (raw) => {
      if (looksLikeSetCookieHeader(raw)) {
        return {
          ok: false,
          code: "ANTDIGITAL_COOKIE_INVALID",
          message:
            "复制的是 Set-Cookie 响应头（含 expires / domain / path 等属性），不是 Request Headers 里的完整 Cookie，请重新复制。",
        };
      }
      const header = normalizeAntDigitalCookie(raw);
      if (!header) {
        return {
          ok: false,
          code: "ANTDIGITAL_COOKIE_INVALID",
          message:
            "Cookie 中没有有效的 key=value 登录态，请从 maas.antdigital.com 的接口请求头复制完整 Cookie。",
        };
      }
      return { ok: true, value: header };
    },
    saveMode: "browser-sync-fallback",
    writeFailed: {
      code: "ANTDIGITAL_COOKIE_WRITE_FAILED",
      message: "写入蚂蚁数科 MaaS Cookie 文件失败。",
    },
  },
  browser: {
    loginStartErrorCode: "ANTDIGITAL_PLAYWRIGHT_LOGIN_START_FAILED",
    loginStartFallbackMessage: "启动蚂蚁数科 MaaS Playwright 登录失败。",
  },
  createRuntime: (context) => {
    const cookieSource = new AntDigitalCookieSource({
      file: context.providerConfig.credentialFile!,
      cookie: context.providerConfig.credentialEnv,
    });
    const client = new AntDigitalClient();
    const service = new AntDigitalService({
      cookieSource,
      fetcher: client,
      cacheTtlMs: context.cacheTtlMs,
      ingestStaleAfterMs: context.ingestStaleAfterMs,
    });
    const browser = new AntDigitalPlaywrightCollector({
      profileDir: context.providerConfig.profileDir!,
      headless: context.settings.headless,
      channel: context.settings.channel,
      executablePath: context.settings.executablePath,
      pollIntervalMs: context.settings.pollMs,
      loginTimeoutMs: context.settings.loginTimeoutMs,
      antdigitalService: service,
      fetcher: client,
      cookieSource,
    });
    return { service, browser, credentialSource: cookieSource };
  },
};
