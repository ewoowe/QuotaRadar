import { existsSync } from "node:fs";
import path from "node:path";

export interface AppConfig {
  host: string;
  port: number;
  logLevel: string;
  cacheTtlMs: number;
  workbuddyCookieFile: string;
  workbuddyCookieEnv: string | undefined;
  deepseekApiKeyFile: string;
  deepseekApiKeyEnv: string | undefined;
  workbuddyProfileDir: string;
  traeProfileDir: string;
  qoderProfileDir: string;
  qoderCookieFile: string;
  qoderCookieEnv: string | undefined;
  doubaoWorkProfileDir: string;
  doubaoWorkHeadless: boolean;
  doubaoWorkCookieFile: string;
  doubaoWorkCookieEnv: string | undefined;
  loomyProfileDir: string;
  loomyCookieFile: string;
  loomyCookieEnv: string | undefined;
  antdigitalProfileDir: string;
  antdigitalCookieFile: string;
  antdigitalCookieEnv: string | undefined;
  qiniuProfileDir: string;
  qiniuCookieFile: string;
  qiniuCookieEnv: string | undefined;
  arkProfileDir: string;
  arkCookieFile: string;
  arkCookieEnv: string | undefined;
  playwrightHeadless: boolean;
  playwrightChannel: string;
  playwrightExecutablePath: string | undefined;
  playwrightPollMs: number;
  playwrightLoginTimeoutMs: number;
}

export function loadEnvFiles(cwd: string = process.cwd()): void {
  for (const name of [".env.local", ".env"]) {
    const file = path.join(cwd, name);
    if (existsSync(file)) {
      process.loadEnvFile(file);
    }
  }
}

function parseInteger(
  value: string | undefined,
  fallback: number,
  name: string,
  min: number,
  max: number,
): number {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return parsed;
}

function parseBoolean(
  value: string | undefined,
  fallback: boolean,
  name: string,
): boolean {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }
  throw new Error(`${name} must be a boolean (true/false)`);
}

export function parseConfig(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): AppConfig {
  const cookieFile = env.WORKBUDDY_COOKIE_FILE?.trim() || ".secrets/workbuddy.cookie";
  const cookieEnv = env.WORKBUDDY_COOKIE?.trim();
  const deepseekKeyFile = env.DEEPSEEK_API_KEY_FILE?.trim() || ".secrets/deepseek.api_key";
  const deepseekKeyEnv = env.DEEPSEEK_API_KEY?.trim();
  const profileDir = env.WORKBUDDY_PROFILE_DIR?.trim() || ".secrets/workbuddy-profile";
  const traeProfileDir = env.TRAE_PROFILE_DIR?.trim() || ".secrets/trae-profile";
  const qoderProfileDir = env.QODER_PROFILE_DIR?.trim() || ".secrets/qoder-profile";
  const qoderCookieFile = env.QODER_COOKIE_FILE?.trim() || ".secrets/qoder.cookie";
  const qoderCookieEnv = env.QODER_COOKIE?.trim();
  const doubaoWorkProfileDir =
    env.DOUBAO_WORK_PROFILE_DIR?.trim() || ".secrets/doubao-work-profile";
  const doubaoWorkHeadless = parseBoolean(
    env.DOUBAO_WORK_HEADLESS,
    parseBoolean(env.PLAYWRIGHT_HEADLESS, true, "PLAYWRIGHT_HEADLESS"),
    "DOUBAO_WORK_HEADLESS",
  );
  const doubaoWorkCookieFile =
    env.DOUBAO_WORK_COOKIE_FILE?.trim() || ".secrets/doubao-work.cookie";
  const doubaoWorkCookieEnv = env.DOUBAO_WORK_COOKIE?.trim();
  const loomyProfileDir = env.LOOMY_PROFILE_DIR?.trim() || ".secrets/loomy-profile";
  const loomyCookieFile = env.LOOMY_COOKIE_FILE?.trim() || ".secrets/loomy.cookie";
  const loomyCookieEnv = env.LOOMY_COOKIE?.trim();
  const antdigitalProfileDir =
    env.ANTDIGITAL_PROFILE_DIR?.trim() || ".secrets/antdigital-profile";
  const antdigitalCookieFile =
    env.ANTDIGITAL_COOKIE_FILE?.trim() || ".secrets/antdigital.cookie";
  const antdigitalCookieEnv = env.ANTDIGITAL_COOKIE?.trim();
  const qiniuProfileDir = env.QINIU_PROFILE_DIR?.trim() || ".secrets/qiniu-profile";
  const qiniuCookieFile = env.QINIU_COOKIE_FILE?.trim() || ".secrets/qiniu.cookie";
  const qiniuCookieEnv = env.QINIU_COOKIE?.trim();
  const arkProfileDir = env.ARK_PROFILE_DIR?.trim() || ".secrets/ark-profile";
  const arkCookieFile = env.ARK_COOKIE_FILE?.trim() || ".secrets/ark.cookie";
  const arkCookieEnv = env.ARK_COOKIE?.trim();
  const executablePath = env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();

  return {
    host: env.HOST?.trim() || "127.0.0.1",
    port: parseInteger(env.PORT, 3000, "PORT", 1, 65_535),
    logLevel: env.LOG_LEVEL?.trim() || "info",
    cacheTtlMs:
      parseInteger(env.QUOTA_CACHE_TTL_SECONDS, 60, "QUOTA_CACHE_TTL_SECONDS", 0, 86_400) *
      1_000,
    workbuddyCookieFile: path.resolve(cwd, cookieFile),
    workbuddyCookieEnv: cookieEnv && cookieEnv.length > 0 ? cookieEnv : undefined,
    deepseekApiKeyFile: path.resolve(cwd, deepseekKeyFile),
    deepseekApiKeyEnv:
      deepseekKeyEnv && deepseekKeyEnv.length > 0 ? deepseekKeyEnv : undefined,
    workbuddyProfileDir: path.resolve(cwd, profileDir),
    traeProfileDir: path.resolve(cwd, traeProfileDir),
    qoderProfileDir: path.resolve(cwd, qoderProfileDir),
    qoderCookieFile: path.resolve(cwd, qoderCookieFile),
    qoderCookieEnv:
      qoderCookieEnv && qoderCookieEnv.length > 0 ? qoderCookieEnv : undefined,
    doubaoWorkProfileDir: path.resolve(cwd, doubaoWorkProfileDir),
    doubaoWorkHeadless,
    doubaoWorkCookieFile: path.resolve(cwd, doubaoWorkCookieFile),
    doubaoWorkCookieEnv:
      doubaoWorkCookieEnv && doubaoWorkCookieEnv.length > 0
        ? doubaoWorkCookieEnv
        : undefined,
    loomyProfileDir: path.resolve(cwd, loomyProfileDir),
    loomyCookieFile: path.resolve(cwd, loomyCookieFile),
    loomyCookieEnv:
      loomyCookieEnv && loomyCookieEnv.length > 0 ? loomyCookieEnv : undefined,
    antdigitalProfileDir: path.resolve(cwd, antdigitalProfileDir),
    antdigitalCookieFile: path.resolve(cwd, antdigitalCookieFile),
    antdigitalCookieEnv:
      antdigitalCookieEnv && antdigitalCookieEnv.length > 0
        ? antdigitalCookieEnv
        : undefined,
    qiniuProfileDir: path.resolve(cwd, qiniuProfileDir),
    qiniuCookieFile: path.resolve(cwd, qiniuCookieFile),
    qiniuCookieEnv:
      qiniuCookieEnv && qiniuCookieEnv.length > 0 ? qiniuCookieEnv : undefined,
    arkProfileDir: path.resolve(cwd, arkProfileDir),
    arkCookieFile: path.resolve(cwd, arkCookieFile),
    arkCookieEnv: arkCookieEnv && arkCookieEnv.length > 0 ? arkCookieEnv : undefined,
    playwrightHeadless: parseBoolean(env.PLAYWRIGHT_HEADLESS, true, "PLAYWRIGHT_HEADLESS"),
    playwrightChannel: env.PLAYWRIGHT_CHANNEL?.trim() || "chrome",
    playwrightExecutablePath:
      executablePath && executablePath.length > 0
        ? path.resolve(cwd, executablePath)
        : undefined,
    playwrightPollMs:
      parseInteger(
        env.PLAYWRIGHT_POLL_SECONDS,
        300,
        "PLAYWRIGHT_POLL_SECONDS",
        0,
        86_400,
      ) * 1_000,
    playwrightLoginTimeoutMs:
      parseInteger(
        env.PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS,
        480,
        "PLAYWRIGHT_LOGIN_TIMEOUT_SECONDS",
        60,
        3_600,
      ) * 1_000,
  };
}
