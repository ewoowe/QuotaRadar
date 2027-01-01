import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { LOOMY_COLLECT_FUNCTION, buildLoomyCollectExpression } from "../src/providers/loomy/in-page.js";

function fakeResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function env(data: unknown, status = 200) {
  return fakeResponse({ success: status < 300, data }, status);
}

function fakeBackend(overrides: Record<string, unknown> = {}) {
  return async (url: string) => {
    if (url.includes("/auth/me")) {
      return overrides.me ?? env({ userId: "u1", maskedPhone: "182****5089" });
    }
    if (url.includes("/auth/points-summary")) {
      return overrides.summary ?? env({ permanent: 5000, daily: 2000 });
    }
    if (url.includes("/points/usage")) {
      return overrides.usage ?? env({ today: "2027-01-01", days: [{ date: "2027-01-01", points: 0 }] });
    }
    if (url.includes("/auth/profile")) {
      return overrides.profile ?? env({ nickname: "测试用户" });
    }
    if (url.includes("view=chat")) {
      return overrides.chat ?? env({ total: 0, list: [] });
    }
    if (url.includes("view=other")) {
      return overrides.other ?? env({ total: 0, list: [] });
    }
    if (url.includes("/points/records")) {
      return overrides.records ?? env({ balance: 5000, dailyBalance: 2000, total: 0, list: [] });
    }
    return fakeResponse({ success: false, error: "not found" }, 404);
  };
}

describe("Loomy in-page collector source", () => {
  it("contains no bundler helpers or template interpolation", () => {
    expect(LOOMY_COLLECT_FUNCTION).not.toContain("__name");
    expect(LOOMY_COLLECT_FUNCTION).not.toContain("${");
    expect(buildLoomyCollectExpression()).toContain("/api/workspace");
    expect(buildLoomyCollectExpression()).toContain("loomy-expected-user-id");
  });

  it("collects points, usage, consumption and credits with the expected user header", async () => {
    const calls: Array<{ url: string; init: { headers: Record<string, string> } }> = [];
    const result = await vm.runInNewContext(buildLoomyCollectExpression(), {
      fetch: async (url: string, init: { headers: Record<string, string> }) => {
        calls.push({ url, init });
        return fakeBackend()(url);
      },
    });

    expect(result.ok).toBe(true);
    expect(result.payload.me).toMatchObject({ userId: "u1" });
    expect(result.payload.summary).toMatchObject({ permanent: 5000, daily: 2000 });
    expect(result.payload.profile).toMatchObject({ nickname: "测试用户" });
    expect(result.payload.chatError).toBeNull();
    expect(result.payload.recordsError).toBeNull();
    expect(calls).toHaveLength(7);
    expect(calls[0]?.url).toBe("/api/workspace/auth/me");
    expect(calls[0]?.init.headers["x-loomy-expected-user-id"]).toBeUndefined();
    const summaryCall = calls.find((call) => call.url.includes("/auth/points-summary"));
    expect(summaryCall?.init.headers["x-loomy-expected-user-id"]).toBe("u1");
    expect(summaryCall?.init.credentials).toBe("include");
  });

  it("maps 401 and UNAUTHENTICATED responses to AUTH_REQUIRED", async () => {
    const status401 = await vm.runInNewContext(buildLoomyCollectExpression(), {
      fetch: async () => fakeResponse({ success: false, code: "UNAUTHENTICATED", error: "请先登录" }, 401),
    });
    expect(status401).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });

    const bodyUnauthenticated = await vm.runInNewContext(buildLoomyCollectExpression(), {
      fetch: async () => fakeResponse({ success: false, code: "UNAUTHENTICATED", error: "请先登录" }, 200),
    });
    expect(bodyUnauthenticated).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });
  });

  it("keeps core data when optional endpoints fail", async () => {
    const result = await vm.runInNewContext(buildLoomyCollectExpression(), {
      fetch: fakeBackend({
        profile: fakeResponse({ success: false, error: "profile unavailable" }, 500),
        chat: fakeResponse({ success: false, error: "chat unavailable" }, 502),
      }),
    });

    expect(result.ok).toBe(true);
    expect(result.payload.summary).toMatchObject({ permanent: 5000 });
    expect(result.payload.profile).toBeNull();
    expect(result.payload.profileError).toContain("HTTP 500");
    expect(result.payload.profileError).toContain("profile unavailable");
    expect(result.payload.chat).toBeNull();
    expect(result.payload.chatError).toContain("HTTP 502");
  });

  it("reports network failures", async () => {
    const result = await vm.runInNewContext(buildLoomyCollectExpression(), {
      fetch: async () => {
        throw new Error("offline");
      },
    });
    expect(result).toMatchObject({ ok: false, code: "NETWORK_ERROR" });
  });
});
