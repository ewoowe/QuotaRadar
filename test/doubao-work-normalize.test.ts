import { describe, expect, it } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import { normalizeDoubaoWorkSnapshot } from "../src/providers/doubao-work/normalize.js";

const NOW = new Date("2026-12-31T04:00:00.000Z");
const PLAN_END = 1_800_000_000_000;
const GIFT_LATE = 1_800_600_000_000;
const GIFT_EXHAUSTED = 1_800_400_000_000;
const GIFT_MID = 1_800_500_000_000;
const SUB_START = 1_799_000_000_000;

function baseOverview() {
  return {
    data: {
      current_subscription: {
        display: { product_name: "个人订阅", short_name: "免费体验" },
        end_time: PLAN_END,
        start_time: SUB_START,
        is_gift: true,
        sku_key: "doubao_personal_exp_work",
        status: 3,
      },
      member_info: { hasActiveSubscription: true },
      quota_balance_overview: {
        has_more: true,
        summaries: [
          { category: 1, remaining_amount: "565", title: "套餐" },
          { category: 3, remaining_amount: "418", title: "赠送" },
        ],
        top_items: [],
        total_remaining_amount: "983",
      },
      package_entitlement_groups: [
        {
          feature_group: "monthly_quota",
          entitlements: [
            {
              display: { title: "豆包工作体验套餐" },
              end_time: PLAN_END,
              sku_key: "doubao_personal_exp_work",
              total_amount: "2,142",
              used_amount: "1,577",
              total_used_percent: 73,
            },
          ],
        },
      ],
      incentive_quota_entitlements: [
        {
          display: { title: "每日签到赠送" },
          end_time: GIFT_LATE,
          sku_key: "doubao_activity_reward",
          total_amount: "200",
          used_amount: "0",
        },
        {
          display: { title: "每日签到赠送" },
          end_time: GIFT_MID,
          sku_key: "doubao_activity_reward",
          total_amount: "400",
          used_amount: "182",
        },
        {
          display: { title: "每日签到赠送" },
          end_time: GIFT_EXHAUSTED,
          sku_key: "doubao_activity_reward",
          total_amount: "200",
          used_amount: "200",
        },
      ],
    },
    code: 0,
    msg: "",
  };
}

describe("normalizeDoubaoWorkSnapshot", () => {
  it("normalizes plan, gift quotas and quota batches", () => {
    const snapshot = normalizeDoubaoWorkSnapshot({ overview: baseOverview() }, NOW);

    expect(snapshot.provider).toBe("doubao-work");
    expect(snapshot.providerLabel).toBe("豆包工作");
    expect(snapshot.account.isPaidUser).toBe(false);
    expect(snapshot.bucket).toMatchObject({
      key: "doubao-work:points",
      category: "included_allowance",
      unit: "points",
      limit: 2942,
      used: 1959,
      remaining: 983,
      source: "playwright",
      confidence: "exact",
    });
    expect(snapshot.bucket.window).toEqual({
      type: "fixed",
      start: new Date(SUB_START).toISOString(),
      end: new Date(PLAN_END).toISOString(),
      resetAt: new Date(PLAN_END).toISOString(),
    });
    expect(snapshot.planName).toBe("免费体验");
    expect(snapshot.planProductName).toBe("个人订阅");
    expect(snapshot.planExpiresAt).toBe(new Date(PLAN_END).toISOString());
    expect(snapshot.planRemaining).toBe(565);
    expect(snapshot.giftRemaining).toBe(418);
    expect(snapshot.warnings).toEqual([]);
    expect(snapshot.sourceNote).toContain("豆包");

    expect(snapshot.packs).toHaveLength(4);
    expect(
      snapshot.packs.map((pack) => ({
        label: pack.label,
        kind: pack.kind,
        total: pack.total,
        used: pack.used,
        remaining: pack.remaining,
        expiresAt: pack.expiresAt,
      })),
    ).toEqual([
      {
        label: "豆包工作体验套餐",
        kind: "plan",
        total: 2142,
        used: 1577,
        remaining: 565,
        expiresAt: new Date(PLAN_END).toISOString(),
      },
      {
        label: "每日签到赠送",
        kind: "gift",
        total: 200,
        used: 200,
        remaining: 0,
        expiresAt: new Date(GIFT_EXHAUSTED).toISOString(),
      },
      {
        label: "每日签到赠送",
        kind: "gift",
        total: 400,
        used: 182,
        remaining: 218,
        expiresAt: new Date(GIFT_MID).toISOString(),
      },
      {
        label: "每日签到赠送",
        kind: "gift",
        total: 200,
        used: 0,
        remaining: 200,
        expiresAt: new Date(GIFT_LATE).toISOString(),
      },
    ]);
  });

  it("falls back to the overview total when entitlement details are missing", () => {
    const snapshot = normalizeDoubaoWorkSnapshot(
      {
        overview: {
          code: 0,
          data: {
            current_subscription: {
              display: { short_name: "标准套餐" },
              end_time: PLAN_END,
              is_gift: false,
            },
            quota_balance_overview: { total_remaining_amount: "1,500", summaries: [] },
          },
        },
      },
      NOW,
    );

    expect(snapshot.account.isPaidUser).toBe(true);
    expect(snapshot.bucket).toMatchObject({
      limit: null,
      used: null,
      remaining: 1500,
      confidence: "derived",
    });
    expect(snapshot.planName).toBe("标准套餐");
    expect(snapshot.planProductName).toBeNull();
    expect(snapshot.packs).toEqual([]);
    expect(snapshot.warnings.some((warning) => warning.includes("明细"))).toBe(true);
  });

  it("accepts an unwrapped overview payload", () => {
    const snapshot = normalizeDoubaoWorkSnapshot(baseOverview(), NOW);
    expect(snapshot.bucket.remaining).toBe(983);
    expect(snapshot.packs).toHaveLength(4);
  });

  it("rejects malformed or empty payloads", () => {
    expect(() => normalizeDoubaoWorkSnapshot(null, NOW)).toThrow(ProviderError);
    expect(() =>
      normalizeDoubaoWorkSnapshot(
        { overview: { code: 0, data: { current_subscription: {}, member_info: {} } } },
        NOW,
      ),
    ).toThrowError("豆包工作额度接口未返回可用的点数数据。");
  });
});
