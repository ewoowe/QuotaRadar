import { describe, expect, it } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import { buildWorkBuddySnapshotFromIngest } from "../src/providers/workbuddy/ingest.js";
import {
  TEST_NOW,
  createFreeAccounts,
  createPaidAccounts,
  createSummaryData,
} from "./fixtures/workbuddy.js";

function validPayload() {
  return {
    summary: { code: 0, data: createSummaryData() },
    freePackages: { code: 0, data: { Accounts: createFreeAccounts() } },
    paidPackages: { code: 0, data: { Accounts: createPaidAccounts() } },
  };
}

describe("buildWorkBuddySnapshotFromIngest", () => {
  it("normalizes browser-collected responses and marks the source as browser_extension", () => {
    const snapshot = buildWorkBuddySnapshotFromIngest(validPayload(), TEST_NOW);

    expect(snapshot.bucket).toMatchObject({
      source: "browser_extension",
      limit: 4500,
      remaining: 2860,
      used: 1640,
      confidence: "exact",
    });
    expect(snapshot.expiry.activeBatchCount).toBe(3);
    expect(snapshot.expiry.nextLabel).toBe("每日签到");
    expect(snapshot.warnings).toEqual([]);
    expect(snapshot.sourceNote).toContain("浏览器扩展");
    expect(snapshot.sourceNote).not.toContain("Cookie 中");
  });

  it("keeps summary totals and adds warnings when package responses are missing or unsuccessful", () => {
    const snapshot = buildWorkBuddySnapshotFromIngest(
      {
        summary: { code: 0, data: createSummaryData() },
        freePackages: null,
        paidPackages: { code: 50_001, msg: "unavailable" },
      },
      TEST_NOW,
    );

    expect(snapshot.bucket).toMatchObject({ limit: 4500, remaining: 2860 });
    expect(snapshot.expiry.activeBatchCount).toBe(0);
    expect(snapshot.breakdown.free).toBeNull();
    expect(snapshot.breakdown.paid).toBeNull();
    expect(snapshot.warnings).toEqual([
      "免费积分批次接口暂不可用，到期明细可能不完整。",
      "付费加量包接口暂不可用，到期明细可能不完整。",
    ]);
  });

  it("rejects missing or unsuccessful summary responses", () => {
    expect(() => buildWorkBuddySnapshotFromIngest(null, TEST_NOW)).toThrow(ProviderError);
    expect(() => buildWorkBuddySnapshotFromIngest({}, TEST_NOW)).toThrow(
      /缺少 summary/,
    );
    expect(() =>
      buildWorkBuddySnapshotFromIngest(
        { summary: { error: "invalid_token" } },
        TEST_NOW,
      ),
    ).toThrow(/汇总响应无效/);
    expect(() =>
      buildWorkBuddySnapshotFromIngest(
        { summary: { code: 50_001, msg: "bad" } },
        TEST_NOW,
      ),
    ).toThrow(ProviderError);
    expect(() =>
      buildWorkBuddySnapshotFromIngest({ summary: { code: 0 } }, TEST_NOW),
    ).toThrow(/汇总数据为空/);
  });

  it("supports data.Response.Data.Accounts and data.Packages envelopes", () => {
    const snapshot = buildWorkBuddySnapshotFromIngest(
      {
        summary: { code: 0, data: createSummaryData() },
        freePackages: {
          code: 0,
          data: { Response: { Data: { Accounts: createFreeAccounts() } } },
        },
        paidPackages: { code: 0, data: { Packages: createPaidAccounts() } },
      },
      TEST_NOW,
    );

    expect(snapshot.expiry.batches).toHaveLength(3);
    expect(snapshot.expiry.batches[0]?.label).toBe("每日签到");
    expect(snapshot.breakdown.paid).toMatchObject({ remaining: 280 });
  });

  it("can mark collected responses as coming from the Playwright collector", () => {
    const snapshot = buildWorkBuddySnapshotFromIngest(validPayload(), TEST_NOW, {
      source: "playwright",
    });

    expect(snapshot.bucket).toMatchObject({
      source: "playwright",
      remaining: 2860,
    });
    expect(snapshot.sourceNote).toContain("Playwright");
  });
});
