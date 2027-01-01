import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Persists a pasted credential to a gitignored secrets file so the user never
 * has to edit files by hand. File permissions are owner-only (600), directory
 * permissions are (700).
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

export async function clearCredentialFile(
  filePath: string,
): Promise<{ cleared: true; path: string }> {
  await rm(filePath, { force: true });
  return { cleared: true, path: filePath };
}

export function countCredentialPairs(value: string): number {
  return value.split(";").length;
}
