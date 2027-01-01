import { readFile } from "node:fs/promises";
import { normalizeCookieHeader } from "../workbuddy/cookie.js";

export interface ArkCookieSource {
  getCookie(): Promise<string | null>;
  describe(): string;
}

export interface ArkCookieSourceOptions {
  cookie?: string | undefined;
  file: string;
}

export interface ArkCookiePair {
  name: string;
  value: string;
}

const COOKIE_ATTRIBUTE_NAMES = new Set([
  "expires",
  "max-age",
  "domain",
  "path",
  "secure",
  "httponly",
  "samesite",
  "priority",
  "partitioned",
]);

/**
 * Volcengine console sessions live on .volcengine.com and include a
 * non-HttpOnly csrfToken cookie that must be echoed in X-Csrf-Token.
 */
export function parseArkCookies(raw: string): ArkCookiePair[] {
  const header = normalizeCookieHeader(raw);
  if (!header) {
    return [];
  }

  const pairs: ArkCookiePair[] = [];
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (
      name === "" ||
      value === "" ||
      /\s/.test(name) ||
      COOKIE_ATTRIBUTE_NAMES.has(name.toLowerCase())
    ) {
      continue;
    }
    pairs.push({ name, value });
  }
  return pairs;
}

export function hasArkCookie(header: string): boolean {
  return parseArkCookies(header).length > 0;
}

export function normalizeArkCookie(raw: string): string | null {
  const pairs = parseArkCookies(raw);
  if (pairs.length === 0) {
    return null;
  }
  return pairs.map((pair) => `${pair.name}=${pair.value}`).join("; ");
}

export function findArkCsrfToken(header: string): string | null {
  for (const pair of parseArkCookies(header)) {
    if (pair.name === "csrfToken") {
      const value = pair.value.replace(/^"(.*)"$/, "$1").trim();
      return value === "" ? null : value;
    }
  }
  return null;
}

export function looksLikeSetCookieHeader(header: string): boolean {
  return /(?:^|;)\s*(?:expires=[^;]*GMT|domain=|max-age=|path=\/|secure|httponly|samesite=)/i.test(
    header,
  );
}

export class ArkCookieSource implements ArkCookieSource {
  private readonly envCookie: string | undefined;
  private readonly filePath: string;
  private runtimeCookie: string | null | undefined = undefined;

  constructor(options: ArkCookieSourceOptions) {
    this.envCookie = options.cookie;
    this.filePath = options.file;
  }

  setCredential(value: string | null): void {
    this.runtimeCookie = value === null ? null : normalizeArkCookie(value);
  }

  async getCookie(): Promise<string | null> {
    if (this.runtimeCookie !== undefined) {
      return this.runtimeCookie;
    }
    if (this.envCookie) {
      return normalizeArkCookie(this.envCookie);
    }

    try {
      const raw = await readFile(this.filePath, "utf8");
      return normalizeArkCookie(raw);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  describe(): string {
    if (this.runtimeCookie === null) {
      return "cleared";
    }
    if (typeof this.runtimeCookie === "string") {
      return `runtime:${this.filePath}`;
    }
    return this.envCookie ? "environment:ARK_COOKIE" : `file:${this.filePath}`;
  }
}
