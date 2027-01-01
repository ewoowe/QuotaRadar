import { FileCredentialSource } from "../../core/credential-source.js";
import { normalizeCookieHeader } from "../workbuddy/cookie.js";

export interface QiniuCookieSource {
  getCookie(): Promise<string | null>;
  describe(): string;
}

export interface QiniuCookieSourceOptions {
  cookie?: string | undefined;
  file: string;
}

export interface QiniuCookiePair {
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
 * Qiniu portal sessions span `.qiniu.com` (portal.qiniu.com / sso.qiniu.com /
 * web-api.qiniu.com), so keep every valid key=value pair from the pasted
 * request header and only reject Set-Cookie attribute fragments.
 */
export function parseQiniuCookies(raw: string): QiniuCookiePair[] {
  const header = normalizeCookieHeader(raw);
  if (!header) {
    return [];
  }

  const pairs: QiniuCookiePair[] = [];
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

export function hasQiniuCookie(header: string): boolean {
  return parseQiniuCookies(header).length > 0;
}

export function normalizeQiniuCookie(raw: string): string | null {
  const pairs = parseQiniuCookies(raw);
  if (pairs.length === 0) {
    return null;
  }
  return pairs.map((pair) => `${pair.name}=${pair.value}`).join("; ");
}

export function looksLikeSetCookieHeader(header: string): boolean {
  return /(?:^|;)\s*(?:expires=[^;]*GMT|domain=|max-age=|path=\/|secure|httponly|samesite=)/i.test(
    header,
  );
}

export class QiniuCookieSource extends FileCredentialSource {
  constructor(options: QiniuCookieSourceOptions) {
    super({
      file: options.file,
      envValue: options.cookie,
      envName: "QINIU_COOKIE",
      normalize: normalizeQiniuCookie,
    });
  }

  async getCookie(): Promise<string | null> {
    return this.getCredential();
  }
}
