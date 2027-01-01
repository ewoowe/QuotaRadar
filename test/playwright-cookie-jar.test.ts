import { access, mkdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BrowserContext, Cookie } from "playwright-core";
import {
  captureAuthCookies,
  clearPlaywrightCookieJar,
  readPlaywrightCookieJar,
  restoreAuthCookies,
  writePlaywrightCookieJar,
} from "../src/services/playwright-cookie-jar.js";

const TEMP_ROOT = path.join(os.tmpdir(), `quota-radar-cookie-jar-${process.pid}`);

beforeEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  await mkdir(TEMP_ROOT, { recursive: true });
});

afterEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
});

function sessionCookie(overrides: Partial<Cookie> = {}): Cookie {
  return {
    name: "session",
    value: "session-value",
    domain: ".portal.qiniu.com",
    path: "/",
    expires: -1,
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    ...overrides,
  };
}

describe("playwright cookie jar", () => {
  it("persists and restores session cookies with owner-only permissions", async () => {
    const jarPath = path.join(TEMP_ROOT, "cookies.json");
    const cookies = [
      sessionCookie(),
      sessionCookie({ name: "analytics", domain: ".example.com" }),
      sessionCookie({ name: "empty", value: "" }),
    ];
    const captured = await captureAuthCookies(
      { cookies: async () => cookies } as unknown as BrowserContext,
      "qiniu.com",
    );
    expect(captured).toHaveLength(1);
    expect(captured[0]).toMatchObject({ name: "session", expires: -1 });

    await writePlaywrightCookieJar(jarPath, captured, "qiniu.com");
    expect((await stat(jarPath)).mode & 0o777).toBe(0o600);
    expect(await readPlaywrightCookieJar(jarPath, "qiniu.com")).toEqual(captured);

    const added: Cookie[] = [];
    const context = {
      addCookies: async (values: Cookie[]) => {
        added.push(...values);
      },
    } as unknown as BrowserContext;
    await restoreAuthCookies(context, jarPath, "qiniu.com");
    expect(added).toEqual(captured);

    await clearPlaywrightCookieJar(jarPath);
    await expect(access(jarPath)).rejects.toThrow();
  });

  it("drops expired cookies and ignores malformed jar files", async () => {
    const jarPath = path.join(TEMP_ROOT, "cookies.json");
    const expired = sessionCookie({
      name: "old",
      expires: Date.now() / 1_000 - 60,
    });
    const valid = sessionCookie({ name: "fresh", expires: Date.now() / 1_000 + 60 });
    await writePlaywrightCookieJar(jarPath, [expired, valid], "qiniu.com");
    expect(await readPlaywrightCookieJar(jarPath, "qiniu.com")).toEqual([valid]);

    await writeFile(jarPath, "not-json", "utf8");
    expect(await readPlaywrightCookieJar(jarPath, "qiniu.com")).toEqual([]);
  });
});
