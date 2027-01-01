import { FileCredentialSource } from "../../core/credential-source.js";
import { normalizeCookieHeader } from "../workbuddy/cookie.js";

export interface QoderCookieSourceOptions {
  cookie?: string | undefined;
  file: string;
}

export interface QoderCookieSource {
  getCookie(): Promise<string | null>;
  describe(): string;
}

export interface QoderCookiePair {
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
 * Converts a pasted Cookie header into Playwright cookies for qoder.com.cn.
 * Only cookies with a non-empty name and value are imported.
 */
export function parseQoderCookies(header: string): QoderCookiePair[] {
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
      return { name, value, domain: ".qoder.com.cn", path: "/" };
    })
    .filter((pair): pair is QoderCookiePair => pair !== null);
}

export function looksLikeSetCookieHeader(header: string): boolean {
  return /(?:^|;)\s*(?:expires=[^;]*GMT|domain=|max-age=|path=\/|secure|httponly|samesite=)/i.test(
    header,
  );
}

/** The Aliyun session cookies have no fixed name; any usable pair counts. */
export function hasQoderCookie(header: string): boolean {
  return parseQoderCookies(header).length > 0;
}

/** The page calls carry the CSRF token from this cookie. */
export function qoderCsrfToken(header: string): string | null {
  return (
    parseQoderCookies(header).find((pair) => pair.name === "qoder_csrf_token")?.value ??
    null
  );
}

export class QoderCookieSource extends FileCredentialSource {
  constructor(options: QoderCookieSourceOptions) {
    super({
      file: options.file,
      envValue: options.cookie,
      envName: "QODER_COOKIE",
      normalize: normalizeCookieHeader,
    });
  }

  async getCookie(): Promise<string | null> {
    return this.getCredential();
  }
}
