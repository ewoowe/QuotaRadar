import { readFile } from "node:fs/promises";
import { normalizeCookieHeader } from "../workbuddy/cookie.js";

export interface DoubaoWorkCookieSourceOptions {
  cookie?: string | undefined;
  file: string;
}

export interface DoubaoWorkCookieSource {
  getCookie(): Promise<string | null>;
  describe(): string;
}

export interface DoubaoCookiePair {
  name: string;
  value: string;
  domain: string;
  path: string;
}

/**
 * Set-Cookie response attributes that sometimes get copied together with a
 * Cookie header; they must never be treated as cookie name/value pairs.
 */
const SET_COOKIE_ATTRIBUTES = new Set([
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
 * Converts a pasted Cookie header into Playwright cookies for doubao.com.
 * Only cookies with a non-empty name and value are imported.
 */
export function parseDoubaoCookies(header: string): DoubaoCookiePair[] {
  const normalized = header
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/^cookie\s*:\s*/i, "");
  return normalized
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const separator = part.indexOf("=");
      if (separator <= 0) {
        return null;
      }
      const name = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (!name || !value || SET_COOKIE_ATTRIBUTES.has(name.toLowerCase())) {
        return null;
      }
      return { name, value, domain: ".doubao.com", path: "/" };
    })
    .filter((pair): pair is DoubaoCookiePair => pair !== null);
}

export function looksLikeSetCookieHeader(header: string): boolean {
  return /(?:^|;)\s*(?:expires=[^;]*GMT|domain=|max-age=|path=\/|secure|httponly|samesite=)/i.test(
    header,
  );
}

export function hasDoubaoSessionCookie(cookieHeader: string): boolean {
  return parseDoubaoCookies(cookieHeader).some(
    (pair) =>
      pair.name === "sessionid" ||
      pair.name === "sessionid_ss" ||
      pair.name === "sid_tt" ||
      pair.name === "sid_guard",
  );
}

export class DoubaoWorkCookieSource implements DoubaoWorkCookieSource {
  private readonly envCookie: string | undefined;
  private readonly filePath: string;

  private runtimeCookie: string | null | undefined = undefined;

  constructor(options: DoubaoWorkCookieSourceOptions) {
    this.envCookie = options.cookie;
    this.filePath = options.file;
  }

  setCredential(value: string | null): void {
    this.runtimeCookie = value === null ? null : normalizeCookieHeader(value);
  }

  async getCookie(): Promise<string | null> {
    if (this.runtimeCookie !== undefined) {
      return this.runtimeCookie;
    }
    if (this.envCookie) {
      return normalizeCookieHeader(this.envCookie);
    }
    try {
      const raw = await readFile(this.filePath, "utf8");
      return normalizeCookieHeader(raw);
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
    return this.envCookie ? "environment:DOUBAO_WORK_COOKIE" : `file:${this.filePath}`;
  }
}
