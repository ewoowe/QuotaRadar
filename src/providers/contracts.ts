import type { FastifyInstance } from "fastify";
import type { CredentialSourceLike } from "../core/credential-source.js";
import type { QuotaEnvelope } from "../core/types.js";
import type { PlaywrightController } from "../browser/types.js";

export type ProviderId =
  | "workbuddy"
  | "deepseek"
  | "trae"
  | "qoder"
  | "loomy"
  | "doubao-work"
  | "antdigital"
  | "qiniu"
  | "ark";

export interface ProviderConfigSpec {
  id: ProviderId;
  profileDir?: { env: string; defaultPath: string };
  credential?: {
    kind: "cookie" | "apiKey";
    env: string;
    fileEnv: string;
    defaultFile: string;
  };
  headlessEnv?: string;
}

export interface ProviderConfig {
  profileDir?: string;
  credentialFile?: string;
  credentialEnv?: string;
  headless?: boolean;
}

export interface PlaywrightSettings {
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollMs: number;
  loginTimeoutMs: number;
}

export interface ProviderBuildContext {
  providerConfig: ProviderConfig;
  settings: PlaywrightSettings;
  cacheTtlMs: number;
  ingestStaleAfterMs: number;
  providerConfigs: Partial<Record<ProviderId, ProviderConfig>>;
}

export interface ProviderQuotaPort {
  getQuota(options?: { force?: boolean }): Promise<QuotaEnvelope>;
  clearSnapshot(): void;
  clearSnapshots(): void;
  acceptIngestedSnapshot?(snapshot: unknown): QuotaEnvelope;
}

export interface ProviderRuntime {
  service?: ProviderQuotaPort;
  browser?: PlaywrightController;
  credentialSource?: CredentialSourceLike;
}

export interface CredentialValidation {
  ok: boolean;
  value?: string;
  code?: string;
  message?: string;
}

export interface CredentialRouteSpec {
  path: string;
  kind: "cookie" | "apiKey";
  bodyLimit: number;
  emptyError: { code: string; message: string };
  validate(raw: string): CredentialValidation;
  saveMode: "reset-browser-direct" | "direct" | "browser-sync" | "browser-sync-fallback";
  writeFailed: { code: string; message: string };
}

export interface BrowserRouteSpec {
  loginStartErrorCode: string;
  loginStartFallbackMessage: string;
  resetClearsCredential?: boolean;
}

export interface ProviderManifest {
  id: ProviderId;
  label: string;
  config: ProviderConfigSpec;
  quotaPaths: string[];
  refresh?: { path: string; mode: "direct" | "cookie-or-browser" };
  credential?: CredentialRouteSpec;
  clearCredentials?: { path: string };
  browser?: BrowserRouteSpec;
  createRuntime(context: ProviderBuildContext): ProviderRuntime;
  registerExtraRoutes?: (
    app: FastifyInstance,
    runtime: ProviderRuntime,
  ) => void;
}
