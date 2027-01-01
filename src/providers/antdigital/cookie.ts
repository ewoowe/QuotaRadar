import { readFile } from "node:fs/promises";
import { normalizeCookieHeader } from "../workbuddy/cookie.js";

export interface AntDigitalCookieSource {
  getCookie(): Promise<string | null>;
  describe(): string;
}

export interface AntDigitalCookieSourceOptions {
  cookie?: string | undefined;
  file: string;
}

export interface AntDigitalCookiePair {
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
 * MaaS sessions live on maas.antdigital.com (and may include sibling
 * .antdigital.com cookies copied from the browser request header). We keep
 * every valid key=value pair and only reject Set-Cookie attribute fragments.
 */
export function parseAntDigitalCookies(raw: string): AntDigitalCookiePair[] {
  const header = normalizeCookieHeader(raw);
  if (!header) {
    return [];
  }

  const pairs: AntDigitalCookiePair[] = [];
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

export function hasAntDigitalCookie(header: string): boolean {
  return parseAntDigitalCookies(header).length > 0;
}

export function normalizeAntDigitalCookie(raw: string): string | null {
  const pairs = parseAntDigitalCookies(raw);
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

export class AntDigitalCookieSource implements AntDigitalCookieSource {
  private readonly envCookie: string | undefined;
  private readonly filePath: string;
  private runtimeCookie: string | null | undefined = undefined;

  constructor(options: AntDigitalCookieSourceOptions) {
    this.envCookie = options.cookie;
    this.filePath = options.file;
  }

  setCredential(value: string | null): void {
    this.runtimeCookie = value === null ? null : normalizeAntDigitalCookie(value);
  }

  async getCookie(): Promise<string | null> {
    if (this.runtimeCookie !== undefined) {
      return this.runtimeCookie;
    }
    if (this.envCookie) {
      return normalizeAntDigitalCookie(this.envCookie);
    }

    try {
      const raw = await readFile(this.filePath, "utf8");
      return normalizeAntDigitalCookie(raw);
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
    return this.envCookie ? "environment:ANTDIGITAL_COOKIE" : `file:${this.filePath}`;
  }
}
