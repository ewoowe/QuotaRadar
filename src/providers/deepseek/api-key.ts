import { readFile } from "node:fs/promises";

export interface DeepSeekApiKeySource {
  getApiKey(): Promise<string | null>;
  describe(): string;
}

export interface DeepSeekApiKeySourceOptions {
  apiKey?: string | undefined;
  file: string;
}

/**
 * Accepts a bare key (`sk-...`), `DEEPSEEK_API_KEY=sk-...`,
 * `Bearer sk-...`, `Authorization: Bearer sk-...` or quoted values.
 */
export function normalizeDeepSeekApiKey(raw: string): string | null {
  const lines = raw
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  if (lines.length === 0) {
    return null;
  }

  let value = lines[0] ?? "";
  value = value.replace(/^export\s+/i, "").trim();
  value = value.replace(/^authorization\s*:\s*/i, "").trim();
  if (/^deepseek_api_key\s*=/i.test(value)) {
    value = value.slice(value.indexOf("=") + 1).trim();
  }
  value = value.replace(/^bearer\s+/i, "").trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }

  if (value.length === 0 || /\s/.test(value)) {
    return null;
  }
  return value;
}

export class DeepSeekApiKeySource implements DeepSeekApiKeySource {
  private readonly envKey: string | undefined;
  private readonly filePath: string;
  private runtimeKey: string | null | undefined = undefined;

  constructor(options: DeepSeekApiKeySourceOptions) {
    this.envKey = options.apiKey;
    this.filePath = options.file;
  }

  setApiKey(value: string | null): void {
    this.runtimeKey = value === null ? null : normalizeDeepSeekApiKey(value);
  }

  async getApiKey(): Promise<string | null> {
    if (this.runtimeKey !== undefined) {
      return this.runtimeKey;
    }
    if (this.envKey) {
      return normalizeDeepSeekApiKey(this.envKey);
    }

    try {
      const raw = await readFile(this.filePath, "utf8");
      return normalizeDeepSeekApiKey(raw);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  describe(): string {
    if (this.runtimeKey === null) {
      return "cleared";
    }
    if (typeof this.runtimeKey === "string") {
      return `runtime:${this.filePath}`;
    }
    return this.envKey ? "environment:DEEPSEEK_API_KEY" : `file:${this.filePath}`;
  }
}
