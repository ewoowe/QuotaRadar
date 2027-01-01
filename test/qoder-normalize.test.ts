import { describe, expect, it } from "vitest";
import { normalizeQoderSnapshot } from "../src/providers/qoder/normalize.js";

const NOW = new Date("2026-12-31T04:00:00.000Z");

function basePayload() {
  return {
    usage: {
      total_quota: {
        quota_summary: {
          used_value: 688,
          limit_value: 2700,
          remaining_value: 2012,
          usage_percentage: 25.48,
          unit: "credits",
        },
      },
      plan_quota: {
        quota_summary: {
          used_value: 100,
          limit_value: 100,
          remaining_value: 0,
          usage_percentage: 100,
          unit: "credits",
        },
      },
      resource_package_quota: {
        quota_summary: {
          used_value: 588,
          limit_value: 2600,
          remaining_value: 2012,
          usage_percentage: 22.62,
          unit: "credits",
        },
        quota_detail: [
          {
            source: "RESOURCE_PACKAGE_SOURCE_PURCHASED",
            limit_value: 2000,
            remaining_value: 1612,
            unit: "credits",
            expires_at: 1_800_000_000_000,
            status: "ACTIVE",
          },
          {
            source: "RESOURCE_PACKAGE_SOURCE_BONUS",
            limit_value: 600,
            remaining_value: 400,
            unit: "credits",
            expires_at: 253_402_214_400_000,
            status: "SUSPENDED",
          },
        ],
      },
      dedicated_resource_package_quota: {
        quota_summary: {
          used_value: 0,
          limit_value: 0,
          remaining_value: 0,
          unit: "credits",
        },
        quota_detail: [],
      },
    },
    userPlan: {
      plan_tier: "pro_plus",
      next_refresh_date: 1_799_000_000_000,
      is_renewed: true,
    },
    userPlanError: null,
  };
}

describe("normalizeQoderSnapshot", () => {
  it("normalizes total, plan and resource quotas plus packs", () => {
    const snapshot = normalizeQoderSnapshot(basePayload(), NOW);

    expect(snapshot.provider).toBe("qoder");
    expect(snapshot.providerLabel).toBe("Qoder CN");
    expect(snapshot.bucket).toMatchObject({
      key: "qoder:credits",
      category: "included_allowance",
      unit: "credits",
      limit: 2700,
      used: 688,
      remaining: 2012,
      source: "playwright",
      confidence: "exact",
    });
    expect(snapshot.planName).toBe("Pro+");
    expect(snapshot.account.isPaidUser).toBe(true);
    expect(snapshot.nextRefreshAt).toBe(new Date(1_799_000_000_000).toISOString());
    expect(snapshot.bucket.window).toEqual({
      type: "fixed",
      start: null,
      end: null,
      resetAt: new Date(1_799_000_000_000).toISOString(),
    });
    expect(snapshot.planQuota).toEqual({ total: 100, used: 100, remaining: 0 });
    expect(snapshot.resourceQuota).toEqual({ total: 2600, used: 588, remaining: 2012 });
    expect(snapshot.packs).toEqual([
      {
        id: "resource-0",
        label: "购买资源包",
        source: "RESOURCE_PACKAGE_SOURCE_PURCHASED",
        total: 2000,
        remaining: 1612,
        expiresAt: new Date(1_800_000_000_000).toISOString(),
        status: "ACTIVE",
      },
      {
        id: "resource-1",
        label: "赠送积分",
        source: "RESOURCE_PACKAGE_SOURCE_BONUS",
        total: 600,
        remaining: 400,
        expiresAt: null,
        status: "SUSPENDED",
      },
    ]);
    expect(snapshot.warnings).toEqual([]);
  });

  it("falls back to summing quota groups and keeps warnings when userplan fails", () => {
    const payload = basePayload();
    delete (payload.usage as Record<string, unknown>).total_quota;
    payload.userPlan = null;
    payload.userPlanError = "Qoder CN 订阅接口暂不可用（HTTP 500）。";

    const snapshot = normalizeQoderSnapshot(payload, NOW);
    expect(snapshot.bucket).toMatchObject({
      limit: 2700,
      used: 688,
      remaining: 2012,
      confidence: "exact",
    });
    expect(snapshot.planName).toBeNull();
    expect(snapshot.nextRefreshAt).toBeNull();
    expect(snapshot.bucket.window).toEqual({ type: "none" });
    expect(snapshot.warnings).toHaveLength(2);
  });

  it("reads dedicated resource packages and their expiry", () => {
    const payload = basePayload();
    payload.usage.dedicated_resource_package_quota = {
      quota_summary: { limit_value: 500, used_value: 100, remaining_value: 400 },
      quota_detail: [
        {
          display_labels: [{ value_i18n: { "zh-CN": "活动专属包" } }],
          limit_value: 500,
          remaining_value: 400,
          expires_at: 1_800_000_000_000,
          status: "ACTIVE",
        },
      ],
    };
    delete (payload.usage as Record<string, unknown>).total_quota;

    const snapshot = normalizeQoderSnapshot(payload, NOW);
    expect(snapshot.bucket.limit).toBe(3200);
    expect(snapshot.dedicatedQuota).toEqual({ total: 500, used: 100, remaining: 400 });
    expect(snapshot.packs.at(-1)).toMatchObject({
      label: "活动专属包",
      total: 500,
      remaining: 400,
    });
  });

  it("rejects malformed or empty usage responses", () => {
    expect(() => normalizeQoderSnapshot({}, NOW)).toThrow(/格式异常/);
    expect(() => normalizeQoderSnapshot({ usage: { unrelated: true } }, NOW)).toThrow(
      /未返回有效额度/,
    );
  });
});
