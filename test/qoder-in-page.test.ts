import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { QODER_COLLECT_FUNCTION, buildQoderCollectExpression } from "../src/providers/qoder/in-page.js";

function fakeResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe("Qoder CN in-page collector source", () => {
  it("contains no bundler helpers or template interpolation", () => {
    expect(QODER_COLLECT_FUNCTION).not.toContain("__name");
    expect(QODER_COLLECT_FUNCTION).not.toContain("${");
    expect(buildQoderCollectExpression()).toContain("/api/v2/me/usages/big_model_credits");
  });

  it("collects usage and userplan with the page CSRF token", async () => {
    const calls: Array<{ url: string; init: { headers: Record<string, string> } }> = [];
    const result = await vm.runInNewContext(buildQoderCollectExpression(), {
      window: { csrfToken: "csrf-123" },
      fetch: async (url: string, init: { headers: Record<string, string> }) => {
        calls.push({ url, init });
        if (url.includes("big_model_credits")) {
          return fakeResponse({ total_quota: { quota_summary: { limit_value: 100 } } });
        }
        return fakeResponse({ plan_tier: "pro_plus", next_refresh_date: 1_800_000_000_000 });
      },
    });

    expect(result.ok).toBe(true);
    expect(result.payload.usage).toMatchObject({
      total_quota: { quota_summary: { limit_value: 100 } },
    });
    expect(result.payload.userPlan).toMatchObject({ plan_tier: "pro_plus" });
    expect(result.payload.userPlanError).toBeNull();
    expect(calls).toHaveLength(2);
    expect(calls[0]?.init.headers["X-CSRF-TOKEN"]).toBe("csrf-123");
    expect(calls[0]?.init.headers["x-requested-with"]).toBe("XMLHttpRequest");
  });

  it("maps 401 and Unauthorized responses to AUTH_REQUIRED", async () => {
    const status401 = await vm.runInNewContext(buildQoderCollectExpression(), {
      window: {},
      fetch: async () => fakeResponse({ errorCode: "Unauthorized" }, 401),
    });
    expect(status401).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });

    const bodyUnauthorized = await vm.runInNewContext(buildQoderCollectExpression(), {
      window: {},
      fetch: async () => fakeResponse({ errorCode: "Unauthorized", errorMessage: "User not authenticated" }, 200),
    });
    expect(bodyUnauthorized).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });
  });

  it("keeps usage data when the userplan endpoint fails", async () => {
    const result = await vm.runInNewContext(buildQoderCollectExpression(), {
      window: {},
      fetch: async (url: string) => {
        if (url.includes("big_model_credits")) {
          return fakeResponse({ total_quota: { quota_summary: { limit_value: 100 } } });
        }
        return fakeResponse({ errorMessage: "plan unavailable" }, 500);
      },
    });

    expect(result.ok).toBe(true);
    expect(result.payload.userPlan).toBeNull();
    expect(result.payload.userPlanError).toContain("HTTP 500");
    expect(result.payload.userPlanError).toContain("plan unavailable");
  });
});
