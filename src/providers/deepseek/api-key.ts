import { FileCredentialSource } from "../../core/credential-source.js";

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

export class DeepSeekApiKeySource extends FileCredentialSource {
  constructor(options: DeepSeekApiKeySourceOptions) {
    super({
      file: options.file,
      envValue: options.apiKey,
      envName: "DEEPSEEK_API_KEY",
      normalize: normalizeDeepSeekApiKey,
    });
  }

  setApiKey(value: string | null): void {
    this.setCredential(value);
  }

  async getApiKey(): Promise<string | null> {
    return this.getCredential();
  }
}
