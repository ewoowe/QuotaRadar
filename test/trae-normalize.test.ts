import { describe, expect, it } from "vitest";
import { normalizeTraeSnapshot } from "../src/providers/trae/normalize.js";

const NOW = new Date("2026-12-31T04:00:00.000Z");

function basePayload() {
  return {
    entitlement: {
      is_credits_billing: true,
      user_entitlement_pack_list: [
        {
          display_desc: "Pro 会员",
          expire_time: 1_800_000_000,
          entitlement_base_info: {
            entitlement_id: "sub-1",
            ent_status: 1,
            product_type: "Pro",
            quota: { credits_limit: 4000 },
            end_time: 1_800_000_000,
          },
          usage: { credits_amount: 1234.5 },
        },
        {
          display_desc: "活动奖励积分",
          expire_time: "2027-01-15T00:00:00.000Z",
          entitlement_base_info: {
            entitlement_id: "bonus-1",
            ent_status: 1,
            product_type: "Package",
            quota: { credits_limit: 500 },
          },
          usage: { credits_amount: 100 },
        },
        {
          display_desc: "已过期套餐",
          entitlement_base_info: {
            ent_status: 2,
            product_type: "Pro",
            quota: { credits_limit: 9999 },
          },
          usage: { credits_amount: 9999 },
        },
      ],
      usage_summary: { total_amount: "4500", consumed_amount: "1334.5" },
      balance_summary: [{ source: "trae", total_balance: "3165.5" }],
    },
    usageWindow: { total_usage_amount: 321.5 },
    usageWindowError: null,
    windowStartDate: "2026-12-02",
    windowEndDate: "2026-12-31",
  };
}

describe("normalizeTraeSnapshot", () => {
  it("normalizes Trae entitlement packs and usage window data", () => {
    const snapshot = normalizeTraeSnapshot(basePayload(), NOW);

    expect(snapshot.provider).toBe("trae");
    expect(snapshot.providerLabel).toBe("Trae CN");
    expect(snapshot.bucket).toMatchObject({
      key: "trae:credits",
      category: "included_allowance",
      unit: "credits",
      limit: 4500,
      used: 1334.5,
      remaining: 3165.5,
      source: "playwright",
      confidence: "exact",
    });
    expect(snapshot.planName).toBe("Pro 会员");
    expect(snapshot.planExpiresAt).toBe("2027-01-15T08:00:00.000Z");
    expect(snapshot.windowUsage).toEqual({
      startDate: "2026-12-02",
      endDate: "2026-12-31",
      totalUsage: 321.5,
    });
    expect(snapshot.packs).toHaveLength(3);
    expect(snapshot.packs.map((pack) => pack.label)).toEqual([
      "活动奖励积分",
      "Pro 会员",
      "已过期套餐",
    ]);
    expect(snapshot.packs[0]).toMatchObject({ active: true });
    expect(snapshot.packs[2]).toMatchObject({
      active: false,
      total: 9999,
      remaining: 0,
    });
    expect(snapshot.sourceNote).toContain("Trae");
    expect(snapshot.warnings).toEqual([]);
  });

  it("unwraps data envelopes, keeps inactive packs in details but excludes them from totals", () => {
    const payload = {
      entitlement: {
        code: 0,
        data: {
          user_entitlement_pack_list: [
            {
              display_desc: "Free",
              entitlement_base_info: { ent_status: 2, quota: { credits_limit: 100 } },
            },
          ],
          usage_summary: { total_amount: 200, consumed_amount: 40 },
          balance_summary: [{ source: "trae", total_balance: 160 }],
        },
      },
      usageWindow: { code: 0, data: { total_usage_amount: "12.34" } },
      usageWindowError: null,
    };

    const snapshot = normalizeTraeSnapshot(payload, NOW);
    expect(snapshot.bucket).toMatchObject({
      limit: 200,
      used: 40,
      remaining: 160,
    });
    expect(snapshot.windowUsage?.totalUsage).toBe(12.34);
    expect(snapshot.packs).toEqual([
      {
        id: "trae-pack-0",
        label: "Free",
        productType: null,
        total: 100,
        used: null,
        remaining: 100,
        expiresAt: null,
        active: false,
      },
    ]);
  });

  it("keeps active exhausted packs in both details and current quota totals", () => {
    const snapshot = normalizeTraeSnapshot(
      {
        entitlement: {
          user_entitlement_pack_list: [
            {
              display_desc: "签到奖励",
              entitlement_base_info: {
                entitlement_id: "used-up-1",
                ent_status: 0,
                quota: { credits_limit: 100 },
              },
              usage: { credits_amount: 100 },
            },
            {
              display_desc: "可用积分包",
              entitlement_base_info: {
                entitlement_id: "active-1",
                ent_status: 0,
                quota: { credits_limit: 50 },
              },
              usage: { credits_amount: 20 },
            },
          ],
        },
      },
      NOW,
    );

    expect(snapshot.bucket).toMatchObject({ limit: 150, used: 120, remaining: 30 });
    expect(snapshot.packs).toHaveLength(2);
    expect(snapshot.packs.find((pack) => pack.label === "签到奖励")).toMatchObject({
      active: true,
      total: 100,
      used: 100,
      remaining: 0,
    });
  });

  it("adds a warning when window usage failed but keeps balance data", () => {
    const snapshot = normalizeTraeSnapshot(
      {
        entitlement: basePayload().entitlement,
        usageWindow: null,
        usageWindowError: "HTTP 400",
      },
      NOW,
    );

    expect(snapshot.windowUsage).toBeNull();
    expect(snapshot.warnings).toEqual([
      "Trae 用量窗口接口暂不可用，周期消耗数据可能缺失。",
    ]);
    expect(snapshot.bucket.remaining).toBe(3165.5);
  });

  it("rejects malformed payloads", () => {
    expect(() => normalizeTraeSnapshot(null, NOW)).toThrow(/格式异常/);
    expect(() =>
      normalizeTraeSnapshot({ entitlement: { user_entitlement_pack_list: [] } }, NOW),
    ).toThrow(/未返回可用的积分数据/);
  });
});
