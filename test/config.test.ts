import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";

describe("parseConfig", () => {
  it("applies Playwright defaults", () => {
    const config = parseConfig({}, "/workspace/app");

    expect(config.port).toBe(3000);
    expect(config.cacheTtlMs).toBe(60_000);
    expect(config.providers.workbuddy.profileDir).toBe(
      "/workspace/app/.secrets/workbuddy-profile",
    );
    expect(config.providers.trae.profileDir).toBe(
      "/workspace/app/.secrets/trae-profile",
    );
    expect(config.providers.qoder.profileDir).toBe(
      "/workspace/app/.secrets/qoder-profile",
    );
    expect(config.providers["doubao-work"].profileDir).toBe(
      "/workspace/app/.secrets/doubao-work-profile",
    );
    expect(config.providers["doubao-work"].credentialFile).toBe(
      "/workspace/app/.secrets/doubao-work.cookie",
    );
    expect(config.providers["doubao-work"].credentialEnv).toBeUndefined();
    expect(config.providers["doubao-work"].headless).toBe(true);
    expect(config.providers.loomy.profileDir).toBe(
      "/workspace/app/.secrets/loomy-profile",
    );
    expect(config.providers.loomy.credentialFile).toBe(
      "/workspace/app/.secrets/loomy.cookie",
    );
    expect(config.providers.loomy.credentialEnv).toBeUndefined();
    expect(config.providers.antdigital.profileDir).toBe(
      "/workspace/app/.secrets/antdigital-profile",
    );
    expect(config.providers.antdigital.credentialFile).toBe(
      "/workspace/app/.secrets/antdigital.cookie",
    );
    expect(config.providers.antdigital.credentialEnv).toBeUndefined();
    expect(config.providers.qiniu.profileDir).toBe(
      "/workspace/app/.secrets/qiniu-profile",
    );
    expect(config.providers.qiniu.credentialFile).toBe(
      "/workspace/app/.secrets/qiniu.cookie",
    );
    expect(config.providers.qiniu.credentialEnv).toBeUndefined();
    expect(config.providers.ark.profileDir).toBe("/workspace/app/.secrets/ark-profile");
    expect(config.providers.ark.credentialFile).toBe(
      "/workspace/app/.secrets/ark.cookie",
    );
    expect(config.providers.ark.credentialEnv).toBeUndefined();
    expect(config.providers.deepseek.credentialFile).toBe(
      "/workspace/app/.secrets/deepseek.api_key",
    );
    expect(config.providers.deepseek.credentialEnv).toBeUndefined();
    expect(config.playwrightHeadless).toBe(true);
    expect(config.playwrightChannel).toBe("chrome");
    expect(config.playwrightExecutablePath).toBeUndefined();
    expect(config.playwrightPollMs).toBe(300_000);
    expect(config.playwrightLoginTimeoutMs).toBe(480_000);
    expect(config.platformSettingsFile).toBe(
      "/workspace/app/data/platform-settings.json",
    );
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
        PLATFORM_SETTINGS_FILE: "state/platforms.json",
      },
      "/workspace/app",
    );

    expect(config.port).toBe(3100);
    expect(config.providers.deepseek.credentialEnv).toBe("sk-env-test");
    expect(config.providers.deepseek.credentialFile).toBe(
      "/workspace/app/secrets/ds.key",
    );
    expect(config.providers.trae.profileDir).toBe("/workspace/app/profiles/trae");
    expect(config.providers.qoder.profileDir).toBe("/workspace/app/profiles/qoder");
    expect(config.providers["doubao-work"].profileDir).toBe(
      "/workspace/app/profiles/doubao-work",
    );
    expect(config.providers["doubao-work"].credentialFile).toBe(
      "/workspace/app/secrets/doubao.cookie",
    );
    expect(config.providers["doubao-work"].credentialEnv).toBe(
      "sessionid=env-test; sid_tt=tt-test",
    );
    expect(config.providers["doubao-work"].headless).toBe(false);
    expect(config.providers.loomy.profileDir).toBe("/workspace/app/profiles/loomy");
    expect(config.providers.loomy.credentialFile).toBe(
      "/workspace/app/secrets/loomy.cookie",
    );
    expect(config.providers.loomy.credentialEnv).toBe("loomy_web_session=env-test");
    expect(config.providers.antdigital.profileDir).toBe(
      "/workspace/app/profiles/antdigital",
    );
    expect(config.providers.antdigital.credentialFile).toBe(
      "/workspace/app/secrets/antdigital.cookie",
    );
    expect(config.providers.antdigital.credentialEnv).toBe(
      "session=env-test; alid=1",
    );
    expect(config.providers.qiniu.profileDir).toBe("/workspace/app/profiles/qiniu");
    expect(config.providers.qiniu.credentialFile).toBe(
      "/workspace/app/secrets/qiniu.cookie",
    );
    expect(config.providers.qiniu.credentialEnv).toBe("session=qiniu-env; qiniu_token=1");
    expect(config.providers.ark.profileDir).toBe("/workspace/app/profiles/ark");
    expect(config.providers.ark.credentialFile).toBe(
      "/workspace/app/secrets/ark.cookie",
    );
    expect(config.providers.ark.credentialEnv).toBe(
      "csrfToken=env-csrf; sessionid=ark-env",
    );
    expect(config.playwrightHeadless).toBe(false);
    expect(config.playwrightChannel).toBe("msedge");
    expect(config.playwrightPollMs).toBe(0);
    expect(config.playwrightLoginTimeoutMs).toBe(120_000);
    expect(config.platformSettingsFile).toBe("/workspace/app/state/platforms.json");
    expect(config.providers.workbuddy.profileDir).toBe("/workspace/app/profiles/wb");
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
