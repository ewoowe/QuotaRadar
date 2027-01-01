import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BrowserContext, Cookie } from "playwright-core";

const SESSION_COOKIE_EXPIRES = -1;

function normalizeDomain(domain: string): string {
  return domain.replace(/^\./, "").toLowerCase();
}

export function cookieMatchesDomain(cookie: Cookie, domain: string): boolean {
  const host = normalizeDomain(cookie.domain);
  const target = domain.toLowerCase();
  return host === target || host.endsWith(`.${target}`);
}

function normalizeCookie(value: unknown): Cookie | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw.name !== "string" || raw.name === "") {
    return null;
  }
  if (typeof raw.value !== "string" || raw.value === "") {
    return null;
  }
  if (typeof raw.domain !== "string" || raw.domain === "") {
    return null;
  }
  if (typeof raw.path !== "string" || raw.path === "") {
    return null;
  }
  const expires =
    typeof raw.expires === "number" && Number.isFinite(raw.expires)
      ? raw.expires
      : SESSION_COOKIE_EXPIRES;
  const sameSite =
    raw.sameSite === "Strict" || raw.sameSite === "Lax" || raw.sameSite === "None"
      ? raw.sameSite
      : "Lax";
  return {
    name: raw.name,
    value: raw.value,
    domain: raw.domain,
    path: raw.path,
    expires,
    httpOnly: raw.httpOnly === true,
    secure: raw.secure === true,
    sameSite,
  };
}

/**
 * Captures auth cookies from a browser context, including session cookies.
 * Chromium drops session cookies (expires=-1) when a persistent profile is
 * reopened, so they must be saved and restored explicitly.
 */
export async function captureAuthCookies(
  context: BrowserContext,
  domain: string,
): Promise<Cookie[]> {
  const cookies = await context.cookies();
  return cookies
    .map(normalizeCookie)
    .filter(
      (cookie): cookie is Cookie =>
        cookie !== null && cookieMatchesDomain(cookie, domain),
    );
}

export async function writePlaywrightCookieJar(
  filePath: string,
  cookies: Cookie[],
  domain: string,
): Promise<void> {
  const filtered = cookies
    .map(normalizeCookie)
    .filter(
      (cookie): cookie is Cookie =>
        cookie !== null && cookieMatchesDomain(cookie, domain),
    );
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(
    filePath,
    JSON.stringify({ cookies: filtered }, null, 2),
    { encoding: "utf8", mode: 0o600 },
  );
  await chmod(filePath, 0o600).catch(() => undefined);
}

export async function readPlaywrightCookieJar(
  filePath: string,
  domain: string,
): Promise<Cookie[]> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as {
      cookies?: unknown;
    };
    if (!Array.isArray(parsed.cookies)) {
      return [];
    }
    const nowSeconds = Date.now() / 1_000;
    return parsed.cookies
      .map(normalizeCookie)
      .filter(
        (cookie): cookie is Cookie =>
          cookie !== null &&
          cookieMatchesDomain(cookie, domain) &&
          (cookie.expires === SESSION_COOKIE_EXPIRES ||
            cookie.expires > nowSeconds),
      );
  } catch {
    return [];
  }
}

export async function restoreAuthCookies(
  context: BrowserContext,
  filePath: string,
  domain: string,
): Promise<void> {
  const cookies = await readPlaywrightCookieJar(filePath, domain);
  if (cookies.length > 0) {
    await context.addCookies(cookies);
  }
}

export async function clearPlaywrightCookieJar(filePath: string): Promise<void> {
  await rm(filePath, { force: true });
}
