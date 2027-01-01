import { FileCredentialSource } from "../../core/credential-source.js";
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

export class DoubaoWorkCookieSource extends FileCredentialSource {
  constructor(options: DoubaoWorkCookieSourceOptions) {
    super({
      file: options.file,
      envValue: options.cookie,
      envName: "DOUBAO_WORK_COOKIE",
      normalize: normalizeCookieHeader,
    });
  }

  async getCookie(): Promise<string | null> {
    return this.getCredential();
  }
}
