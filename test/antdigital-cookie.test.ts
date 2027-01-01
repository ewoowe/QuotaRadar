import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AntDigitalCookieSource,
  hasAntDigitalCookie,
  looksLikeSetCookieHeader,
  normalizeAntDigitalCookie,
  parseAntDigitalCookies,
} from "../src/providers/antdigital/cookie.js";

const TEMP_ROOT = path.join(os.tmpdir(), `quota-radar-antdigital-cookie-${process.pid}`);

beforeEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  await mkdir(TEMP_ROOT, { recursive: true });
});

afterEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
});

describe("Ant Digital MaaS cookie helpers", () => {
  it("parses pasted Cookie headers and strips Set-Cookie attributes", () => {
    const pairs = parseAntDigitalCookies(
      "Cookie: session=abc; alid=1; empty=; novalue; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.antdigital.com; path=/; secure",
    );
    expect(pairs).toEqual([
      { name: "session", value: "abc" },
      { name: "alid", value: "1" },
    ]);
    expect(hasAntDigitalCookie("session=abc")).toBe(true);
    expect(hasAntDigitalCookie("not-a-cookie")).toBe(false);
  });

  it("normalizes multiline pasted cookies and rejects invalid input", () => {
    expect(normalizeAntDigitalCookie("Cookie: session=abc\nalid=1")).toBe(
      "session=abc; alid=1",
    );
    expect(
      normalizeAntDigitalCookie(
        "session=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.antdigital.com; path=/; secure; HttpOnly",
      ),
    ).toBe("session=abc");
    expect(
      normalizeAntDigitalCookie("session=abc; path=/; SameSite=Lax; token=a=b=="),
    ).toBe("session=abc; token=a=b==");
    expect(normalizeAntDigitalCookie("   ")).toBeNull();
    expect(normalizeAntDigitalCookie("no-equals-sign")).toBeNull();
    expect(
      looksLikeSetCookieHeader(
        "session=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.antdigital.com; path=/; secure",
      ),
    ).toBe(true);
    expect(looksLikeSetCookieHeader("Cookie: session=abc; alid=1")).toBe(false);
  });

  it("prefers runtime overrides, then env, then file", async () => {
    const file = path.join(TEMP_ROOT, "antdigital.cookie");
    await writeFile(file, "session=file\n", "utf8");

    const fileSource = new AntDigitalCookieSource({ file });
    expect(await fileSource.getCookie()).toBe("session=file");
    expect(fileSource.describe()).toBe(`file:${file}`);

    fileSource.setCredential("Cookie: session=runtime; alid=1");
    expect(await fileSource.getCookie()).toBe("session=runtime; alid=1");
    expect(fileSource.describe()).toBe(`runtime:${file}`);

    fileSource.setCredential(null);
    expect(await fileSource.getCookie()).toBeNull();
    expect(fileSource.describe()).toBe("cleared");

    const envSource = new AntDigitalCookieSource({
      file,
      cookie: "session=env; alid=env",
    });
    expect(await envSource.getCookie()).toBe("session=env; alid=env");
    expect(envSource.describe()).toBe("environment:ANTDIGITAL_COOKIE");
  });
});
