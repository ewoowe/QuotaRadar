import { existsSync } from "node:fs";
import path from "node:path";
import type { ProviderConfig, ProviderId } from "./providers/contracts.js";
import { providerManifests } from "./providers/registry.js";

export interface AppConfig {
  host: string;
  port: number;
  logLevel: string;
  cacheTtlMs: number;
  playwrightHeadless: boolean;
  playwrightChannel: string;
  playwrightExecutablePath: string | undefined;
  playwrightPollMs: number;
  playwrightLoginTimeoutMs: number;
  platformSettingsFile?: string;
  providers: Record<ProviderId, ProviderConfig>;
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

function resolveOptionalPath(cwd: string, value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? path.resolve(cwd, trimmed) : undefined;
}

function parseProviderConfigs(
  env: NodeJS.ProcessEnv,
  cwd: string,
  defaultHeadless: boolean,
): Record<ProviderId, ProviderConfig> {
  const providers: Partial<Record<ProviderId, ProviderConfig>> = {};
  for (const manifest of providerManifests) {
    const spec = manifest.config;
    const config: ProviderConfig = {};
    if (spec.profileDir) {
      const dir = env[spec.profileDir.env]?.trim() || spec.profileDir.defaultPath;
      config.profileDir = path.resolve(cwd, dir);
    }
    if (spec.credential) {
      const file =
        env[spec.credential.fileEnv]?.trim() || spec.credential.defaultFile;
      config.credentialFile = path.resolve(cwd, file);
      const envValue = env[spec.credential.env]?.trim();
      if (envValue && envValue.length > 0) {
        config.credentialEnv = envValue;
      }
    }
    if (spec.headlessEnv) {
      config.headless = parseBoolean(
        env[spec.headlessEnv],
        defaultHeadless,
        spec.headlessEnv,
      );
    }
    providers[spec.id] = config;
  }
  return providers as Record<ProviderId, ProviderConfig>;
}

export function parseConfig(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): AppConfig {
  const playwrightHeadless = parseBoolean(
    env.PLAYWRIGHT_HEADLESS,
    true,
    "PLAYWRIGHT_HEADLESS",
  );
  return {
    host: env.HOST?.trim() || "127.0.0.1",
    port: parseInteger(env.PORT, 3000, "PORT", 1, 65_535),
    logLevel: env.LOG_LEVEL?.trim() || "info",
    cacheTtlMs:
      parseInteger(env.QUOTA_CACHE_TTL_SECONDS, 60, "QUOTA_CACHE_TTL_SECONDS", 0, 86_400) *
      1_000,
    playwrightHeadless,
    playwrightChannel: env.PLAYWRIGHT_CHANNEL?.trim() || "chrome",
    playwrightExecutablePath: resolveOptionalPath(cwd, env.PLAYWRIGHT_EXECUTABLE_PATH),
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
    platformSettingsFile: path.resolve(
      cwd,
      env.PLATFORM_SETTINGS_FILE?.trim() || "data/platform-settings.json",
    ),
    providers: parseProviderConfigs(env, cwd, playwrightHeadless),
  };
}
