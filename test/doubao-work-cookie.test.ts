import { describe, expect, it } from "vitest";
import {
  DoubaoWorkCookieSource,
  hasDoubaoSessionCookie,
  looksLikeSetCookieHeader,
  parseDoubaoCookies,
} from "../src/providers/doubao-work/cookie.js";

describe("Doubao Work cookie source", () => {
  it("parses a Cookie header into Playwright cookies", () => {
    const pairs = parseDoubaoCookies(
      "Cookie: sessionid=abc123; sid_tt=tt456; ttwid=w1; empty=; =novalue",
    );
    expect(pairs).toEqual([
      { name: "sessionid", value: "abc123", domain: ".doubao.com", path: "/" },
      { name: "sid_tt", value: "tt456", domain: ".doubao.com", path: "/" },
      { name: "ttwid", value: "w1", domain: ".doubao.com", path: "/" },
    ]);
    expect(hasDoubaoSessionCookie("sessionid=abc123; sid_tt=tt456")).toBe(true);
    expect(hasDoubaoSessionCookie("ttwid=w1; passport_csrf_token=t")).toBe(false);
    expect(
      hasDoubaoSessionCookie(
        "msToken=abc; expires=Thu, 07 Jan 2027 19:09:35 GMT; domain=bytedance.com; path=/; secure",
      ),
    ).toBe(false);
    expect(
      looksLikeSetCookieHeader(
        "msToken=abc; expires=Thu, 07 Jan 2027 19:09:35 GMT; domain=bytedance.com; path=/; secure",
      ),
    ).toBe(true);
    expect(parseDoubaoCookies("sessionid=abc; expires=Thu, 07 Jan 2027 19:09:35 GMT; domain=.doubao.com; path=/; secure")).toEqual([
      { name: "sessionid", value: "abc", domain: ".doubao.com", path: "/" },
    ]);
  });

  it("reads cookies from env first and then from file", async () => {
    const source = new DoubaoWorkCookieSource({
      file: "/tmp/quota-radar-nonexistent-doubao.cookie",
      cookie: "sessionid=env-session",
    });
    expect(await source.getCookie()).toBe("sessionid=env-session");
    expect(source.describe()).toBe("environment:DOUBAO_WORK_COOKIE");

    const missing = new DoubaoWorkCookieSource({
      file: "/tmp/quota-radar-nonexistent-doubao.cookie",
      cookie: undefined,
    });
    expect(await missing.getCookie()).toBeNull();
  });
});
