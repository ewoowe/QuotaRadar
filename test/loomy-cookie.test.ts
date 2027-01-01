import { describe, expect, it, vi } from "vitest";
import { LoomyDirectClient } from "../src/providers/loomy/client.js";
import {
  LoomyCookieSource,
  hasLoomyCookie,
  loomySessionToken,
  looksLikeSetCookieHeader,
  normalizeLoomyCookie,
  parseLoomyCookies,
} from "../src/providers/loomy/cookie.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const ME = { userId: "u1", maskedPhone: "182****5089" };
const SUMMARY = { permanent: 5000, daily: 2000 };
const USAGE = {
  timezone: "Asia/Shanghai",
  today: "2027-01-01",
  days: [{ date: "2027-01-01", points: 0 }],
};
const PROFILE = { nickname: "测试用户" };
const CHAT = { total: 0, list: [] };
const OTHER = { total: 0, list: [] };
const RECORDS = { balance: 5000, dailyBalance: 2000, total: 0, list: [] };

function makeFetch(overrides: Record<string, Response> = {}) {
  return vi.fn(async (url: string | URL) => {
    const text = String(url);
    for (const [needle, response] of Object.entries(overrides)) {
      if (text.includes(needle)) {
        return response;
      }
    }
    if (text.includes("/auth/me")) return jsonResponse({ success: true, data: ME });
    if (text.includes("/auth/points-summary")) return jsonResponse({ success: true, data: SUMMARY });
    if (text.includes("/points/usage")) return jsonResponse({ success: true, data: USAGE });
    if (text.includes("/auth/profile")) return jsonResponse({ success: true, data: PROFILE });
    if (text.includes("view=chat")) return jsonResponse({ success: true, data: CHAT });
    if (text.includes("view=other")) return jsonResponse({ success: true, data: OTHER });
    if (text.includes("/points/records")) return jsonResponse({ success: true, data: RECORDS });
    return jsonResponse({ success: false, error: "not found" }, 404);
  });
}

describe("loomy cookie helpers", () => {
  it("parses pasted Cookie headers and keeps the session pair", () => {
    const pairs = parseLoomyCookies("Cookie: acw_tc=abc; loomy_web_session=tok; empty=; novalue");
    expect(pairs).toEqual([
      { name: "acw_tc", value: "abc", domain: ".loomy.xunfei.cn", path: "/" },
      { name: "loomy_web_session", value: "tok", domain: ".loomy.xunfei.cn", path: "/" },
    ]);
    expect(hasLoomyCookie("acw_tc=abc")).toBe(false);
    expect(hasLoomyCookie("loomy_web_session=tok")).toBe(true);
    expect(loomySessionToken("acw_tc=abc; loomy_web_session=tok")).toBe("tok");
    expect(looksLikeSetCookieHeader("loomy_web_session=tok; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.loomy.xunfei.cn; path=/; secure")).toBe(true);
  });

  it("accepts a bare session token and strips set-cookie attributes", () => {
    expect(normalizeLoomyCookie("a1b2c3d4e5f6g7h8i9j0")).toBe(
      "loomy_web_session=a1b2c3d4e5f6g7h8i9j0",
    );
    expect(
      normalizeLoomyCookie(
        "loomy_web_session=tok; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.loomy.xunfei.cn; path=/; secure; HttpOnly",
      ),
    ).toBe("loomy_web_session=tok");
    expect(normalizeLoomyCookie("acw_tc=abc")).toBe("acw_tc=abc");
    expect(normalizeLoomyCookie("   ")).toBeNull();
  });

  it("re-reads the cookie file and prefers an environment cookie", async () => {
    const source = new LoomyCookieSource({
      file: "/tmp/quota-radar-test-loomy.cookie",
      cookie: "loomy_web_session=env",
    });
    expect(await source.getCookie()).toBe("loomy_web_session=env");
    expect(source.describe()).toBe("environment:LOOMY_COOKIE");

    const fileSource = new LoomyCookieSource({
      file: "/tmp/quota-radar-test-loomy.cookie",
    });
    expect(await fileSource.getCookie()).toBeNull();
    expect(fileSource.describe()).toBe("file:/tmp/quota-radar-test-loomy.cookie");
  });
});

describe("LoomyDirectClient", () => {
  it("fetches points, usage, consumption and credits directly with the saved Cookie", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const baseFetch = makeFetch();
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return baseFetch(url);
    });
    const client = new LoomyDirectClient({
      getCookie: async () => "acw_tc=abc; loomy_web_session=tok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => new Date("2027-01-01T07:00:00.000Z"),
    });

    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("ok");
    expect(envelope.snapshot).toMatchObject({
      provider: "loomy",
      account: { userId: "u1", nickname: "测试用户", maskedPhone: "182****5089" },
      bucket: {
        remaining: 7000,
        source: "web_session",
        confidence: "exact",
        observedAt: "2027-01-01T07:00:00.000Z",
      },
      permanentPoints: 5000,
      dailyPoints: 2000,
    });
    expect(envelope.snapshot?.warnings).toEqual([]);

    expect(calls.length).toBe(7);
    expect(calls.every((call) => call.url.startsWith("https://loomy.xunfei.cn/api/workspace/"))).toBe(
      true,
    );
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.Cookie).toBe("acw_tc=abc; loomy_web_session=tok");
    expect(headers.Referer).toBe("https://loomy.xunfei.cn/profile/usage");
    const summaryCall = calls.find((call) => call.url.includes("/auth/points-summary"));
    expect((summaryCall?.init.headers as Record<string, string>)["x-loomy-expected-user-id"]).toBe(
      "u1",
    );
  });

  it("returns not_configured when no Cookie or no session is present", async () => {
    const fetchImpl = vi.fn();
    const missing = new LoomyDirectClient({
      getCookie: async () => null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const env = await missing.fetchSnapshot();
    expect(env.status).toBe("not_configured");
    expect(env.error?.code).toBe("LOOMY_NOT_CONFIGURED");

    const withoutSession = new LoomyDirectClient({
      getCookie: async () => "acw_tc=abc",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const env2 = await withoutSession.fetchSnapshot();
    expect(env2.status).toBe("not_configured");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps an expired Cookie to auth_required", async () => {
    const client = new LoomyDirectClient({
      getCookie: async () => "loomy_web_session=old",
      fetchImpl: (async () =>
        jsonResponse({ success: false, code: "UNAUTHENTICATED", error: "请先登录" }, 401)) as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("auth_required");
    expect(envelope.error?.code).toBe("LOOMY_AUTH_REQUIRED");
  });

  it("maps network errors and upstream HTTP errors", async () => {
    const network = new LoomyDirectClient({
      getCookie: async () => "loomy_web_session=ok",
      fetchImpl: (async () => {
        throw new Error("socket hang up");
      }) as typeof fetch,
    });
    const networkEnvelope = await network.fetchSnapshot();
    expect(networkEnvelope.status).toBe("error");
    expect(networkEnvelope.error?.code).toBe("LOOMY_NETWORK_ERROR");

    const upstream = new LoomyDirectClient({
      getCookie: async () => "loomy_web_session=ok",
      fetchImpl: makeFetch({
        "/auth/points-summary": jsonResponse({ success: false, error: "服务繁忙" }, 503),
      }) as unknown as typeof fetch,
    });
    const upstreamEnvelope = await upstream.fetchSnapshot();
    expect(upstreamEnvelope.status).toBe("error");
    expect(upstreamEnvelope.error?.code).toBe("LOOMY_UPSTREAM_ERROR");
    expect(upstreamEnvelope.error?.message).toContain("503");
  });

  it("keeps core data and records warnings when optional sections fail", async () => {
    const fetchImpl = makeFetch({
      "/auth/profile": jsonResponse({ success: false, error: "profile down" }, 500),
      "view=chat": jsonResponse({ success: false, error: "chat down" }, 502),
      "view=other": jsonResponse({ success: false, error: "other down" }, 502),
      "/points/records": jsonResponse({ success: false, error: "records down" }, 500),
    });
    const client = new LoomyDirectClient({
      getCookie: async () => "loomy_web_session=ok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("ok");
    expect(envelope.snapshot?.provider).toBe("loomy");
    expect(envelope.snapshot?.bucket.remaining).toBe(7000);
    expect(envelope.snapshot?.consumption).toBeNull();
    expect(envelope.snapshot?.credits).toBeNull();
    expect(envelope.snapshot?.warnings.length).toBe(4);
    expect(envelope.snapshot?.warnings[0]).toContain("个人资料");
  });

  it("returns auth_required when an optional call discovers an expired session", async () => {
    const fetchImpl = makeFetch({
      "/points/records": jsonResponse({ success: false, code: "UNAUTHENTICATED", error: "请先登录" }, 401),
    });
    const client = new LoomyDirectClient({
      getCookie: async () => "loomy_web_session=ok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("auth_required");
  });
});
