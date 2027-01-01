import { readFile } from "node:fs/promises";

export interface CredentialSourceLike {
  getCredential?(): Promise<string | null>;
  getCookie?(): Promise<string | null>;
  getApiKey?(): Promise<string | null>;
  setCredential?(value: string | null): void;
  setApiKey?(value: string | null): void;
  describe(): string;
}

export interface ManagedCredentialSource extends CredentialSourceLike {
  getCredential(): Promise<string | null>;
  setCredential(value: string | null): void;
  describe(): string;
}

export function credentialSourceKind(source: CredentialSourceLike): "cookie" | "api-key" {
  if (typeof source.getCookie === "function") {
    return "cookie";
  }
  if (typeof source.getApiKey === "function") {
    return "api-key";
  }
  return "cookie";
}

export async function readSourceCredential(
  source: CredentialSourceLike,
): Promise<string | null> {
  if (typeof source.getCredential === "function") {
    return source.getCredential();
  }
  if (typeof source.getCookie === "function") {
    return source.getCookie();
  }
  if (typeof source.getApiKey === "function") {
    return source.getApiKey();
  }
  return null;
}

export function writeSourceCredential(
  source: CredentialSourceLike | undefined,
  value: string | null,
): void {
  if (!source) {
    return;
  }
  if (typeof source.setCredential === "function") {
    source.setCredential(value);
    return;
  }
  if (typeof source.setApiKey === "function") {
    source.setApiKey(value);
  }
}

export interface FileCredentialSourceOptions {
  file: string;
  envValue?: string | undefined;
  envName: string;
  normalize: (raw: string) => string | null;
}

/**
 * Shared runtime > environment > file credential resolution. Runtime overrides
 * come from the dashboard and suppress env/file until process restart.
 */
export class FileCredentialSource implements ManagedCredentialSource {
  private readonly envValue: string | undefined;
  private readonly envName: string;
  private readonly filePath: string;
  private readonly normalize: (raw: string) => string | null;
  private runtimeValue: string | null | undefined = undefined;

  constructor(options: FileCredentialSourceOptions) {
    this.envValue = options.envValue;
    this.envName = options.envName;
    this.filePath = options.file;
    this.normalize = options.normalize;
  }

  setCredential(value: string | null): void {
    this.runtimeValue = value === null ? null : this.normalize(value);
  }

  async getCredential(): Promise<string | null> {
    if (this.runtimeValue !== undefined) {
      return this.runtimeValue;
    }
    if (this.envValue) {
      return this.normalize(this.envValue);
    }
    try {
      const raw = await readFile(this.filePath, "utf8");
      return this.normalize(raw);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  describe(): string {
    if (this.runtimeValue === null) {
      return "cleared";
    }
    if (typeof this.runtimeValue === "string") {
      return `runtime:${this.filePath}`;
    }
    return this.envValue ? `environment:${this.envName}` : `file:${this.filePath}`;
  }
}
