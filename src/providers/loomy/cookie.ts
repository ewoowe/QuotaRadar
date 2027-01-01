import { FileCredentialSource } from "../../core/credential-source.js";
import { normalizeCookieHeader } from "../workbuddy/cookie.js";
import { LOOMY_SESSION_COOKIE } from "./constants.js";

export interface LoomyCookieSourceOptions {
  cookie?: string | undefined;
  file: string;
}

export interface LoomyCookieSource {
  getCookie(): Promise<string | null>;
  describe(): string;
}

export interface LoomyCookiePair {
  name: string;
  value: string;
  domain: string;
  path: string;
}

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
 * Converts a pasted Cookie header into Playwright cookies for loomy.xunfei.cn.
 * Only cookies with a non-empty name and value are imported.
 */
export function parseLoomyCookies(header: string): LoomyCookiePair[] {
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
      return { name, value, domain: ".loomy.xunfei.cn", path: "/" };
    })
    .filter((pair): pair is LoomyCookiePair => pair !== null);
}

export function looksLikeSetCookieHeader(header: string): boolean {
  return /(?:^|;)\s*(?:expires=[^;]*GMT|domain=|max-age=|path=\/|secure|httponly|samesite=)/i.test(
    header,
  );
}

/** The web session is carried by a single `loomy_web_session` cookie. */
export function loomySessionToken(header: string): string | null {
  return (
    parseLoomyCookies(header).find((pair) => pair.name === LOOMY_SESSION_COOKIE)?.value ??
    null
  );
}

export function hasLoomyCookie(header: string): boolean {
  return loomySessionToken(header) !== null;
}

/**
 * Keeps only the cookie pairs Loomy needs and turns multi-line pasted values
 * into a single request header. A bare token is accepted as the session value.
 */
export function normalizeLoomyCookie(header: string): string | null {
  const trimmed = header.replace(/^\uFEFF/, "").trim();
  const prefixed =
    trimmed.length >= 16 && !/[=;\r\n]/.test(trimmed)
      ? `${LOOMY_SESSION_COOKIE}=${trimmed}`
      : trimmed;
  const normalized = normalizeCookieHeader(prefixed);
  if (!normalized) {
    return null;
  }
  const pairs = parseLoomyCookies(normalized);
  if (pairs.length === 0) {
    return null;
  }
  return pairs.map((pair) => `${pair.name}=${pair.value}`).join("; ");
}

export class LoomyCookieSource extends FileCredentialSource {
  constructor(options: LoomyCookieSourceOptions) {
    super({
      file: options.file,
      envValue: options.cookie,
      envName: "LOOMY_COOKIE",
      normalize: normalizeLoomyCookie,
    });
  }

  async getCookie(): Promise<string | null> {
    return this.getCredential();
  }
}
