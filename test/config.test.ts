import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";

describe("parseConfig", () => {
  it("applies Playwright defaults", () => {
    const config = parseConfig({}, "/workspace/app");

    expect(config.port).toBe(3000);
    expect(config.cacheTtlMs).toBe(60_000);
    expect(config.workbuddyProfileDir).toBe("/workspace/app/.secrets/workbuddy-profile");
    expect(config.traeProfileDir).toBe("/workspace/app/.secrets/trae-profile");
    expect(config.qoderProfileDir).toBe("/workspace/app/.secrets/qoder-profile");
    expect(config.doubaoWorkProfileDir).toBe(
      "/workspace/app/.secrets/doubao-work-profile",
    );
    expect(config.doubaoWorkCookieFile).toBe(
      "/workspace/app/.secrets/doubao-work.cookie",
    );
    expect(config.doubaoWorkCookieEnv).toBeUndefined();
    expect(config.doubaoWorkHeadless).toBe(true);
    expect(config.loomyProfileDir).toBe("/workspace/app/.secrets/loomy-profile");
    expect(config.loomyCookieFile).toBe("/workspace/app/.secrets/loomy.cookie");
    expect(config.loomyCookieEnv).toBeUndefined();
    expect(config.antdigitalProfileDir).toBe(
      "/workspace/app/.secrets/antdigital-profile",
    );
    expect(config.antdigitalCookieFile).toBe(
      "/workspace/app/.secrets/antdigital.cookie",
    );
    expect(config.antdigitalCookieEnv).toBeUndefined();
    expect(config.qiniuProfileDir).toBe("/workspace/app/.secrets/qiniu-profile");
    expect(config.qiniuCookieFile).toBe("/workspace/app/.secrets/qiniu.cookie");
    expect(config.qiniuCookieEnv).toBeUndefined();
    expect(config.arkProfileDir).toBe("/workspace/app/.secrets/ark-profile");
    expect(config.arkCookieFile).toBe("/workspace/app/.secrets/ark.cookie");
    expect(config.arkCookieEnv).toBeUndefined();
    expect(config.deepseekApiKeyFile).toBe("/workspace/app/.secrets/deepseek.api_key");
    expect(config.deepseekApiKeyEnv).toBeUndefined();
    expect(config.playwrightHeadless).toBe(true);
    expect(config.playwrightChannel).toBe("chrome");
    expect(config.playwrightExecutablePath).toBeUndefined();
    expect(config.playwrightPollMs).toBe(300_000);
    expect(config.playwrightLoginTimeoutMs).toBe(480_000);
  });

  it("parses Playwright environment overrides", () => {
    const config = parseConfig(
      {
        PORT: "3100",
        PLAYWRIGHT_HEADLESS: "false",
        PLAYWRIGHT_CHANNEL: "msedge",
        PLAYWRIGHT_POLL_SECONDS: "0",
        PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS: "120",
        WORKBUDDY_PROFILE_DIR: "profiles/wb",
        TRAE_PROFILE_DIR: "profiles/trae",
        QODER_PROFILE_DIR: "profiles/qoder",
        DOUBAO_WORK_PROFILE_DIR: "profiles/doubao-work",
        DOUBAO_WORK_COOKIE_FILE: "secrets/doubao.cookie",
        DOUBAO_WORK_COOKIE: "sessionid=env-test; sid_tt=tt-test",
        DOUBAO_WORK_HEADLESS: "false",
        LOOMY_PROFILE_DIR: "profiles/loomy",
        LOOMY_COOKIE_FILE: "secrets/loomy.cookie",
        LOOMY_COOKIE: "loomy_web_session=env-test",
        ANTDIGITAL_PROFILE_DIR: "profiles/antdigital",
        ANTDIGITAL_COOKIE_FILE: "secrets/antdigital.cookie",
        ANTDIGITAL_COOKIE: "session=env-test; alid=1",
        QINIU_PROFILE_DIR: "profiles/qiniu",
        QINIU_COOKIE_FILE: "secrets/qiniu.cookie",
        QINIU_COOKIE: "session=qiniu-env; qiniu_token=1",
        ARK_PROFILE_DIR: "profiles/ark",
        ARK_COOKIE_FILE: "secrets/ark.cookie",
        ARK_COOKIE: "csrfToken=env-csrf; sessionid=ark-env",
        DEEPSEEK_API_KEY: "sk-env-test",
        DEEPSEEK_API_KEY_FILE: "secrets/ds.key",
      },
      "/workspace/app",
    );

    expect(config.port).toBe(3100);
    expect(config.deepseekApiKeyEnv).toBe("sk-env-test");
    expect(config.deepseekApiKeyFile).toBe("/workspace/app/secrets/ds.key");
    expect(config.traeProfileDir).toBe("/workspace/app/profiles/trae");
    expect(config.qoderProfileDir).toBe("/workspace/app/profiles/qoder");
    expect(config.doubaoWorkProfileDir).toBe("/workspace/app/profiles/doubao-work");
    expect(config.doubaoWorkCookieFile).toBe("/workspace/app/secrets/doubao.cookie");
    expect(config.doubaoWorkCookieEnv).toBe("sessionid=env-test; sid_tt=tt-test");
    expect(config.doubaoWorkHeadless).toBe(false);
    expect(config.loomyProfileDir).toBe("/workspace/app/profiles/loomy");
    expect(config.loomyCookieFile).toBe("/workspace/app/secrets/loomy.cookie");
    expect(config.loomyCookieEnv).toBe("loomy_web_session=env-test");
    expect(config.antdigitalProfileDir).toBe("/workspace/app/profiles/antdigital");
    expect(config.antdigitalCookieFile).toBe("/workspace/app/secrets/antdigital.cookie");
    expect(config.antdigitalCookieEnv).toBe("session=env-test; alid=1");
    expect(config.qiniuProfileDir).toBe("/workspace/app/profiles/qiniu");
    expect(config.qiniuCookieFile).toBe("/workspace/app/secrets/qiniu.cookie");
    expect(config.qiniuCookieEnv).toBe("session=qiniu-env; qiniu_token=1");
    expect(config.arkProfileDir).toBe("/workspace/app/profiles/ark");
    expect(config.arkCookieFile).toBe("/workspace/app/secrets/ark.cookie");
    expect(config.arkCookieEnv).toBe("csrfToken=env-csrf; sessionid=ark-env");
    expect(config.playwrightHeadless).toBe(false);
    expect(config.playwrightChannel).toBe("msedge");
    expect(config.playwrightPollMs).toBe(0);
    expect(config.playwrightLoginTimeoutMs).toBe(120_000);
    expect(config.workbuddyProfileDir).toBe("/workspace/app/profiles/wb");
  });

  it("rejects invalid boolean and numeric values", () => {
    expect(() => parseConfig({ PLAYWRIGHT_HEADLESS: "maybe" })).toThrow(
      /PLAYWRIGHT_HEADLESS/,
    );
    expect(() => parseConfig({ PLAYWRIGHT_POLL_SECONDS: "-1" })).toThrow(
      /PLAYWRIGHT_POLL_SECONDS/,
    );
    expect(() => parseConfig({ PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS: "10" })).toThrow(
      /PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS/,
    );
  });
});
