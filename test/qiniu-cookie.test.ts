import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  QiniuCookieSource,
  hasQiniuCookie,
  looksLikeSetCookieHeader,
  normalizeQiniuCookie,
  parseQiniuCookies,
} from "../src/providers/qiniu/cookie.js";

const TEMP_ROOT = path.join(os.tmpdir(), `quota-radar-qiniu-cookie-${process.pid}`);

beforeEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  await mkdir(TEMP_ROOT, { recursive: true });
});

afterEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
});

describe("Qiniu cookie helpers", () => {
  it("parses pasted Cookie headers and strips Set-Cookie attributes", () => {
    const pairs = parseQiniuCookies(
      "Cookie: session=abc; qiniu_token=1; empty=; novalue; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.qiniu.com; path=/; secure; HttpOnly",
    );
    expect(pairs).toEqual([
      { name: "session", value: "abc" },
      { name: "qiniu_token", value: "1" },
    ]);
    expect(hasQiniuCookie("session=abc")).toBe(true);
    expect(hasQiniuCookie("not-a-cookie")).toBe(false);
  });

  it("normalizes multiline pasted cookies and preserves values containing equals", () => {
    expect(normalizeQiniuCookie("Cookie: session=abc\nqiniu_token=1")).toBe(
      "session=abc; qiniu_token=1",
    );
    expect(
      normalizeQiniuCookie(
        "session=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.qiniu.com; path=/; secure; HttpOnly",
      ),
    ).toBe("session=abc");
    expect(
      normalizeQiniuCookie("session=abc; path=/; SameSite=Lax; token=a=b=="),
    ).toBe("session=abc; token=a=b==");
    expect(normalizeQiniuCookie("   ")).toBeNull();
    expect(normalizeQiniuCookie("no-equals-sign")).toBeNull();
    expect(
      looksLikeSetCookieHeader(
        "session=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.qiniu.com; path=/; secure",
      ),
    ).toBe(true);
    expect(looksLikeSetCookieHeader("Cookie: session=abc; qiniu_token=1")).toBe(false);
  });

  it("prefers runtime overrides, then env, then file", async () => {
    const file = path.join(TEMP_ROOT, "qiniu.cookie");
    await writeFile(file, "session=file\n", "utf8");

    const fileSource = new QiniuCookieSource({ file });
    expect(await fileSource.getCookie()).toBe("session=file");
    expect(fileSource.describe()).toBe(`file:${file}`);

    fileSource.setCredential("Cookie: session=runtime; qiniu_token=1");
    expect(await fileSource.getCookie()).toBe("session=runtime; qiniu_token=1");
    expect(fileSource.describe()).toBe(`runtime:${file}`);

    fileSource.setCredential(null);
    expect(await fileSource.getCookie()).toBeNull();
    expect(fileSource.describe()).toBe("cleared");

    const envSource = new QiniuCookieSource({
      file,
      cookie: "session=env; qiniu_token=env",
    });
    expect(await envSource.getCookie()).toBe("session=env; qiniu_token=env");
    expect(envSource.describe()).toBe("environment:QINIU_COOKIE");
  });

  it("returns null for a missing cookie file", async () => {
    const source = new QiniuCookieSource({ file: path.join(TEMP_ROOT, "missing.cookie") });
    expect(await source.getCookie()).toBeNull();
  });
});
