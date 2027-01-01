import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export class CookieFileError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "CookieFileError";
    this.code = code;
  }
}

/**
 * Persists a pasted Cookie header to a gitignored secrets file so the user
 * never has to edit files by hand. The file is written with owner-only
 * permissions (600) and the directory with 700.
 */
export async function saveSecretFile(
  filePath: string,
  content: string,
): Promise<{ saved: true; path: string }> {
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(filePath, `${content}\n`, { encoding: "utf8", mode: 0o600 });
  await chmod(filePath, 0o600).catch(() => undefined);
  return { saved: true, path: filePath };
}

export async function saveCookieToFile(
  filePath: string,
  rawCookie: string,
  normalize: (raw: string) => string | null,
): Promise<{ saved: true; pairs: number; path: string }> {
  const normalized = normalize(rawCookie);
  if (!normalized) {
    throw new CookieFileError(
      "COOKIE_EMPTY",
      "Cookie 内容为空或格式不正确：请粘贴请求头里的完整 Cookie（可带 Cookie: 前缀，或每行一对 key=value）。",
    );
  }

  const result = await saveSecretFile(filePath, normalized);
  return { saved: true, pairs: normalized.split(";").length, path: result.path };
}

export async function clearCookieFile(
  filePath: string,
): Promise<{ cleared: true; path: string }> {
  await rm(filePath, { force: true });
  return { cleared: true, path: filePath };
}
