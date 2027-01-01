import type { ProviderManifest } from "../contracts.js";
import { TraePlaywrightCollector } from "./playwright.js";
import { TraeService } from "./service.js";

export const traeManifest: ProviderManifest = {
  id: "trae",
  label: "Trae",
  config: {
    id: "trae",
    profileDir: { env: "TRAE_PROFILE_DIR", defaultPath: ".secrets/trae-profile" },
  },
  quotaPaths: ["/api/trae/quota"],
  clearCredentials: { path: "/api/trae/credentials" },
  browser: {
    loginStartErrorCode: "TRAE_PLAYWRIGHT_LOGIN_START_FAILED",
    loginStartFallbackMessage: "启动 Trae Playwright 登录失败。",
  },
  createRuntime: (context) => {
    const service = new TraeService({
      ingestStaleAfterMs: context.ingestStaleAfterMs,
    });
    const browser = new TraePlaywrightCollector({
      profileDir: context.providerConfig.profileDir!,
      headless: context.settings.headless,
      channel: context.settings.channel,
      executablePath: context.settings.executablePath,
      pollIntervalMs: context.settings.pollMs,
      loginTimeoutMs: context.settings.loginTimeoutMs,
      traeService: service,
    });
    return { service, browser };
  },
};
