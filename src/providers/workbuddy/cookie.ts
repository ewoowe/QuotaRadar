import { readFile } from "node:fs/promises";

export interface CookieSource {
  getCookie(): Promise<string | null>;
  describe(): string;
  /** Runtime override used by the dashboard: null suppresses env/file until restart. */
  setCredential?(value: string | null): void;
}

export interface WorkBuddyCookieSourceOptions {
  cookie?: string | undefined;
  file: string;
}

/**
 * Turns a pasted Cookie header (with or without a leading "Cookie:") into a
 * single-line header value. Supports multiple lines so users can paste one
 * cookie pair per line.
 */
export function normalizeCookieHeader(raw: string): string | null {
  const lines = raw
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  if (lines.length === 0) {
    return null;
  }

  const header = lines
    .map((line) => line.replace(/^cookie\s*:\s*/i, "").trim())
    .filter((line) => line.length > 0)
    .join("; ");

  return header.includes("=") ? header : null;
}

/**
 * The WorkBuddy billing endpoints reject requests that only carry analytics or
 * routing cookies. A copy-pasted header must include an authenticated session
 * cookie (or the short-lived session_2 cookie).
 */
export function looksLikeSetCookieHeader(header: string): boolean {
  return /(?:^|;)\s*(?:expires=[^;]*GMT|domain=|max-age=|path=\/|secure|httponly|samesite=)/i.test(
    header,
  );
}

export function hasWorkBuddySessionCookie(cookieHeader: string): boolean {
  return cookieHeader.split(";").some((part) => {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      return false;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    return (name === "session" || name === "session_2") && value.length > 0;
  });
}

export class WorkBuddyCookieSource implements CookieSource {
  private readonly envCookie: string | undefined;
  private readonly filePath: string;
  private runtimeCookie: string | null | undefined = undefined;

  constructor(options: WorkBuddyCookieSourceOptions) {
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
    return this.envCookie ? "environment:WORKBUDDY_COOKIE" : `file:${this.filePath}`;
  }
}
