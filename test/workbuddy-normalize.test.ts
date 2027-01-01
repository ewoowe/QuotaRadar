import { describe, expect, it } from "vitest";
import {
  normalizeWorkBuddySnapshot,
  parseWorkBuddyDate,
} from "../src/providers/workbuddy/normalize.js";
import {
  TEST_NOW,
  createFreeAccounts,
  createPaidAccounts,
  createSummaryData,
} from "./fixtures/workbuddy.js";

describe("normalizeWorkBuddySnapshot", () => {
  it("uses summary totals and builds active batches from package accounts", () => {
    const snapshot = normalizeWorkBuddySnapshot({
      summary: createSummaryData(),
      freeAccounts: createFreeAccounts(),
      paidAccounts: createPaidAccounts(),
      fetchedAt: TEST_NOW,
      warnings: ["warn-a", "warn-b", "warn-a"],
    });

    expect(snapshot.provider).toBe("workbuddy");
    expect(snapshot.fetchedAt).toBe("2026-12-31T04:00:00.000Z");
    expect(snapshot.account.isPaidUser).toBe(true);

    expect(snapshot.bucket).toMatchObject({
      key: "workbuddy:credits",
      unit: "credits",
      category: "included_allowance",
      limit: 4500,
      remaining: 2860,
      used: 1640,
      source: "web_session",
      confidence: "exact",
      observedAt: "2026-12-31T04:00:00.000Z",
    });

    expect(snapshot.expiry.batches).toHaveLength(3);
    expect(snapshot.expiry.batches.map((batch) => batch.remaining)).toEqual([
      50, 1280, 280,
    ]);
    expect(snapshot.expiry.batches[0]).toMatchObject({
      kind: "free",
      label: "每日签到",
      remaining: 50,
      total: 100,
      expiresAt: "2027-01-02T02:00:00.000Z",
      packageCode: "TCACA_code_000_signin",
    });

    expect(snapshot.expiry).toMatchObject({
      nextExpiresAt: "2027-01-02T02:00:00.000Z",
      nextRemaining: 50,
      nextLabel: "每日签到",
      activeBatchCount: 3,
      activeRemaining: 1610,
    });

    expect(snapshot.breakdown.free).toEqual({
      total: 4100,
      remaining: 1330,
      batchCount: 2,
    });
    expect(snapshot.breakdown.paid).toEqual({
      total: 500,
      remaining: 280,
      batchCount: 1,
    });
    expect(snapshot.warnings).toEqual(["warn-a", "warn-b"]);
  });

  it("falls back to package accounts when summary has no packages", () => {
    const snapshot = normalizeWorkBuddySnapshot({
      summary: createSummaryData({ Packages: [], TotalCredits: null }),
      freeAccounts: createFreeAccounts(),
      paidAccounts: createPaidAccounts(),
      fetchedAt: TEST_NOW,
      warnings: [],
    });

    expect(snapshot.account.isPaidUser).toBe(true);
    expect(snapshot.bucket).toMatchObject({
      limit: 4600,
      remaining: 1610,
      used: 2990,
      confidence: "derived",
    });
  });

  it("falls back to TotalCredits when no batches are available", () => {
    const snapshot = normalizeWorkBuddySnapshot({
      summary: createSummaryData({ Packages: [], TotalCredits: 42 }),
      freeAccounts: [],
      paidAccounts: [],
      fetchedAt: TEST_NOW,
      warnings: [],
    });

    expect(snapshot.bucket).toMatchObject({
      limit: null,
      remaining: 42,
      used: null,
      confidence: "derived",
    });
    expect(snapshot.expiry.activeBatchCount).toBe(0);
    expect(snapshot.expiry.batches).toEqual([]);
    expect(snapshot.breakdown.free).toBeNull();
    expect(snapshot.breakdown.paid).toBeNull();
  });

  it("deduplicates identical batches returned by both package endpoints, keeping the free copy", () => {
    const shared = createPaidAccounts();
    const snapshot = normalizeWorkBuddySnapshot({
      summary: createSummaryData(),
      freeAccounts: shared,
      paidAccounts: shared,
      fetchedAt: TEST_NOW,
      warnings: [],
    });

    expect(snapshot.expiry.activeBatchCount).toBe(1);
    expect(snapshot.expiry.batches).toHaveLength(1);
    expect(snapshot.breakdown.free).toMatchObject({ remaining: 280, batchCount: 1 });
    expect(snapshot.breakdown.paid).toBeNull();
  });

  it("uses summary CreditGroups for the breakdown so it reconciles with totals", () => {
    const summary = createSummaryData({
      TotalCredits: 28855.11,
      Packages: [],
      CreditGroups: [
        {
          Kind: "plan_base",
          Name: "套餐基础积分",
          CycleTotalCapacity: "1500",
          CycleRemainCapacity: "1500",
          TotalCount: 1,
        },
        {
          Kind: "plan_bonus",
          Name: "套餐赠送积分",
          CycleTotalCapacity: "2500",
          CycleRemainCapacity: "2500",
          TotalCount: 1,
        },
        {
          Kind: "benefit",
          Name: "平台奖励积分",
          CycleTotalCapacity: "27409",
          CycleRemainCapacity: "24855.11000439",
          TotalCount: 44,
        },
        {
          Kind: "addon",
          Name: "购买积分",
          CycleTotalCapacity: "0",
          CycleRemainCapacity: "0",
          TotalCount: 0,
        },
      ],
    });

    const snapshot = normalizeWorkBuddySnapshot({
      summary,
      freeAccounts: [],
      paidAccounts: [],
      fetchedAt: TEST_NOW,
      warnings: [],
    });

    expect(snapshot.breakdown.free).toEqual({
      total: 31409,
      remaining: 28855.11,
      batchCount: 46,
    });
    expect(snapshot.breakdown.paid).toBeNull();
    // TotalCredits is used only when package totals are unavailable.
    expect(snapshot.bucket.remaining).toBe(28855.11);
  });

  it("keeps unknown values as null instead of inventing zeroes", () => {
    const snapshot = normalizeWorkBuddySnapshot({
      summary: createSummaryData({ Packages: [], TotalCredits: null }),
      freeAccounts: [],
      paidAccounts: [],
      fetchedAt: TEST_NOW,
      warnings: [],
    });

    expect(snapshot.bucket.limit).toBeNull();
    expect(snapshot.bucket.remaining).toBeNull();
    expect(snapshot.bucket.used).toBeNull();
    expect(snapshot.account.isPaidUser).toBe(true);
  });
});

describe("parseWorkBuddyDate", () => {
  it("treats offset-less WorkBuddy timestamps as Asia/Shanghai", () => {
    expect(parseWorkBuddyDate("2026-12-17 10:12:21")).toBe(
      "2026-12-17T02:12:21.000Z",
    );
    expect(parseWorkBuddyDate("2026/12/17 10:12:21")).toBe(
      "2026-12-17T02:12:21.000Z",
    );
  });

  it("accepts ISO strings, unix seconds and invalid input", () => {
    expect(parseWorkBuddyDate("2027-01-02T02:00:00.000Z")).toBe(
      "2027-01-02T02:00:00.000Z",
    );
    expect(parseWorkBuddyDate(1_800_000_000)).toBe("2027-01-15T08:00:00.000Z");
    expect(parseWorkBuddyDate("")).toBeNull();
    expect(parseWorkBuddyDate("not-a-date")).toBeNull();
    expect(parseWorkBuddyDate(null)).toBeNull();
  });
});
