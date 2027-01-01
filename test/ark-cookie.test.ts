import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ArkCookieSource,
  findArkCsrfToken,
  hasArkCookie,
  looksLikeSetCookieHeader,
  normalizeArkCookie,
  parseArkCookies,
} from "../src/providers/ark/cookie.js";

const TEMP_ROOT = path.join(os.tmpdir(), `quota-radar-ark-cookie-${process.pid}`);

beforeEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  await mkdir(TEMP_ROOT, { recursive: true });
});

afterEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
});

describe("Ark cookie helpers", () => {
  it("parses pasted Cookie headers and strips Set-Cookie attributes", () => {
    const pairs = parseArkCookies(
      "Cookie: csrfToken=csrf-123; sessionid=abc; empty=; novalue; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.volcengine.com; path=/; secure; HttpOnly",
    );
    expect(pairs).toEqual([
      { name: "csrfToken", value: "csrf-123" },
      { name: "sessionid", value: "abc" },
    ]);
    expect(hasArkCookie("csrfToken=csrf-123; sessionid=abc")).toBe(true);
    expect(hasArkCookie("not-a-cookie")).toBe(false);
    expect(findArkCsrfToken("csrfToken=csrf-123; sessionid=abc")).toBe("csrf-123");
    expect(findArkCsrfToken("csrfToken=\"quoted-token\"; sessionid=abc")).toBe("quoted-token");
    expect(findArkCsrfToken("sessionid=abc")).toBeNull();
  });

  it("normalizes multiline pasted cookies and preserves values containing equals", () => {
    expect(normalizeArkCookie("Cookie: csrfToken=csrf-123\nsessionid=abc")).toBe(
      "csrfToken=csrf-123; sessionid=abc",
    );
    expect(
      normalizeArkCookie(
        "session=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.volcengine.com; path=/; secure; HttpOnly",
      ),
    ).toBe("session=abc");
    expect(
      normalizeArkCookie("session=abc; path=/; SameSite=Lax; token=a=b=="),
    ).toBe("session=abc; token=a=b==");
    expect(normalizeArkCookie("   ")).toBeNull();
    expect(normalizeArkCookie("no-equals-sign")).toBeNull();
    expect(
      looksLikeSetCookieHeader(
        "session=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.volcengine.com; path=/; secure",
      ),
    ).toBe(true);
    expect(looksLikeSetCookieHeader("Cookie: session=abc; ark_token=1")).toBe(false);
  });

  it("prefers runtime overrides, then env, then file", async () => {
    const file = path.join(TEMP_ROOT, "ark.cookie");
    await writeFile(file, "session=file\n", "utf8");

    const fileSource = new ArkCookieSource({ file });
    expect(await fileSource.getCookie()).toBe("session=file");
    expect(fileSource.describe()).toBe(`file:${file}`);

    fileSource.setCredential("Cookie: session=runtime; ark_token=1");
    expect(await fileSource.getCookie()).toBe("session=runtime; ark_token=1");
    expect(fileSource.describe()).toBe(`runtime:${file}`);

    fileSource.setCredential(null);
    expect(await fileSource.getCookie()).toBeNull();
    expect(fileSource.describe()).toBe("cleared");

    const envSource = new ArkCookieSource({
      file,
      cookie: "session=env; ark_token=env",
    });
    expect(await envSource.getCookie()).toBe("session=env; ark_token=env");
    expect(envSource.describe()).toBe("environment:ARK_COOKIE");
  });

  it("returns null for a missing cookie file", async () => {
    const source = new ArkCookieSource({ file: path.join(TEMP_ROOT, "missing.cookie") });
    expect(await source.getCookie()).toBeNull();
  });
});
