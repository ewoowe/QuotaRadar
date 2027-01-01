import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  WorkBuddyCookieSource,
  hasWorkBuddySessionCookie,
  normalizeCookieHeader,
} from "../src/providers/workbuddy/cookie.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("normalizeCookieHeader", () => {
  it("keeps a plain header, strips an optional Cookie prefix and joins lines", () => {
    expect(normalizeCookieHeader("session=abc; session_2=def")).toBe(
      "session=abc; session_2=def",
    );
    expect(normalizeCookieHeader("Cookie: session=abc; session_2=def\n")).toBe(
      "session=abc; session_2=def",
    );
    expect(
      normalizeCookieHeader("# comment\nsession=abc\nCookie: session_2=def\n\n"),
    ).toBe("session=abc; session_2=def");
  });

  it("rejects empty or non-cookie content", () => {
    expect(normalizeCookieHeader("")).toBeNull();
    expect(normalizeCookieHeader("   \n")).toBeNull();
    expect(normalizeCookieHeader("not a cookie header")).toBeNull();
  });
});

describe("hasWorkBuddySessionCookie", () => {
  it("requires an actual session cookie, not just analytics or routing cookies", () => {
    expect(hasWorkBuddySessionCookie("session=abc; session_2=def")).toBe(true);
    expect(hasWorkBuddySessionCookie("qcloud_from=a; session_2=def")).toBe(true);
    expect(
      hasWorkBuddySessionCookie("qcloud_from=a; tgw_l7_route=b; i18next=zh"),
    ).toBe(false);
    expect(hasWorkBuddySessionCookie("session=; session_2=   ")).toBe(false);
    expect(hasWorkBuddySessionCookie("my_session=abc; other=session=abc")).toBe(
      false,
    );
  });
});

describe("WorkBuddyCookieSource", () => {
  it("re-reads the cookie file on every call so updates apply without a restart", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quota-radar-cookie-"));
    tempDirs.push(dir);
    const file = path.join(dir, "workbuddy.cookie");

    await writeFile(file, "Cookie: session=first; session_2=value1\n", "utf8");
    const source = new WorkBuddyCookieSource({ file });

    expect(await source.getCookie()).toBe("session=first; session_2=value1");

    await writeFile(file, "session=second; session_2=value2\n", "utf8");
    expect(await source.getCookie()).toBe("session=second; session_2=value2");
  });

  it("returns null for a missing file and prefers an environment cookie", async () => {
    const missing = new WorkBuddyCookieSource({
      file: path.join(os.tmpdir(), "quota-radar-does-not-exist", "workbuddy.cookie"),
    });
    expect(await missing.getCookie()).toBeNull();

    const fromEnv = new WorkBuddyCookieSource({
      cookie: "session=env-cookie",
      file: "/unused/path",
    });
    expect(await fromEnv.getCookie()).toBe("session=env-cookie");
    expect(fromEnv.describe()).toBe("environment:WORKBUDDY_COOKIE");
  });
});
