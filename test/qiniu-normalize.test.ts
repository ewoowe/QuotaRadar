import { describe, expect, it } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import { normalizeQiniuSnapshot } from "../src/providers/qiniu/normalize.js";

const FETCHED_AT = new Date("2027-01-01T07:00:00.000Z");

function pack(overrides: Record<string, unknown> = {}) {
  return {
    unique_key: "pack-1",
    respack_name: "标准存储资源包",
    quantity: 1,
    total_amount: 100,
    used_amount: 40,
    respack_unit: "GB",
    status: "RESPACK_STATUS_IN_USE",
    expiration_start: 1767225600,
    expiration_end: 1799996400,
    policy: "CARRY_OVER_POLICY_BIND_TO_END",
    item_name: "标准存储",
    item_code: "storage_standard",
    zone_name: "华东-浙江",
    available_time: "全天",
    order_hash: "order-1",
    po_id: "po-1",
    update_time: 1767225600,
    ...overrides,
  };
}

function rawPayload(overrides: Record<string, unknown> = {}) {
  return {
    respackList: {
      records: [pack()],
      total: 1,
      loaded: 1,
    },
    monthOverview: {
      records: [
        {
          unique_key: "month-1",
          item_name: "标准存储",
          zone_name: "华东-浙江",
          available_time: "全天",
          respack_unit: "GB",
          total_surplus: 110,
          month_used: 40,
          month_remain: 110,
        },
      ],
      total: 1,
      loaded: 1,
    },
    monthOverviewError: null,
    ...overrides,
  };
}

describe("normalizeQiniuSnapshot", () => {
  it("normalizes respack list and month overview", () => {
    const snapshot = normalizeQiniuSnapshot(rawPayload(), FETCHED_AT);

    expect(snapshot).toMatchObject({
      provider: "qiniu",
      providerLabel: "七牛云",
      fetchedAt: "2027-01-01T07:00:00.000Z",
      totalPacks: 1,
      activePacks: 1,
      inUsePacks: 1,
      expiringSoonPacks: 1,
      primaryUnit: "GB",
      bucket: {
        key: "qiniu:respack:GB",
        label: "七牛云GB资源包可用余量",
        category: "included_allowance",
        unit: "GB",
        window: { type: "none" },
        limit: 100,
        used: 40,
        remaining: 60,
        source: "web_session",
        confidence: "exact",
        observedAt: "2027-01-01T07:00:00.000Z",
      },
      warnings: [],
    });
    expect(snapshot.account.isPaidUser).toBe(true);
    expect(snapshot.packs).toHaveLength(1);
    expect(snapshot.packs[0]).toMatchObject({
      id: "pack-1",
      label: "标准存储资源包",
      status: "IN_USE",
      statusLabel: "使用中",
      unit: "GB",
      total: 100,
      used: 40,
      remaining: 60,
      policy: "CARRY_OVER_POLICY_BIND_TO_END",
      itemName: "标准存储",
      zoneName: "华东-浙江",
      availableTime: "全天",
      orderHash: "order-1",
      expiresAt: new Date(1799996400 * 1000).toISOString(),
    });
    expect(snapshot.monthOverview).toEqual([
      {
        id: "month-1",
        itemName: "标准存储",
        zoneName: "华东-浙江",
        availableTime: "全天",
        unit: "GB",
        totalSurplus: 110,
        monthUsed: 40,
        monthRemain: 110,
      },
    ]);

    expect(
      normalizeQiniuSnapshot(rawPayload(), FETCHED_AT, "playwright").bucket,
    ).toMatchObject({ source: "playwright" });
  });

  it("maps status aliases and numeric statuses, and aggregates only active packs of the primary unit", () => {
    const snapshot = normalizeQiniuSnapshot(
      rawPayload({
        respackList: {
          records: [
            pack({ unique_key: "p1", status: 2, total_amount: 100, used_amount: 40 }),
            pack({
              unique_key: "p2",
              status: "RESPACK_STATUS_UNUSED",
              expiration_end: 1803884400,
              total_amount: 50,
              used_amount: 0,
            }),
            pack({
              unique_key: "p3",
              status: "RESPACK_STATUS_IN_USE",
              respack_unit: "万次",
              total_amount: 10,
              used_amount: 2,
              expiration_end: 1803884400,
            }),
            pack({
              unique_key: "p4",
              status: "RESPACK_STATUS_EXPIRED",
              total_amount: 999,
              used_amount: 999,
              expiration_end: 1765000000,
            }),
            pack({ unique_key: "p5", status: 3, total_amount: 30, used_amount: 30 }),
          ],
          total: 5,
          loaded: 5,
        },
      }),
      FETCHED_AT,
    );

    expect(snapshot.totalPacks).toBe(5);
    expect(snapshot.activePacks).toBe(3);
    expect(snapshot.inUsePacks).toBe(2);
    expect(snapshot.expiringSoonPacks).toBe(1);
    expect(snapshot.primaryUnit).toBe("GB");
    expect(snapshot.bucket).toMatchObject({
      key: "qiniu:respack:GB",
      limit: 150,
      used: 40,
      remaining: 110,
    });
    expect(snapshot.packs.map((item) => item.status)).toEqual([
      "IN_USE",
      "UNUSED",
      "IN_USE",
      "EXPIRED",
      "EXHAUSTED",
    ]);
    expect(snapshot.packs[4]).toMatchObject({ statusLabel: "已用完", remaining: 0 });
    expect(snapshot.warnings.some((warning) => warning.includes("多种计量单位"))).toBe(true);
  });

  it("derives remaining values, handles string numbers and empty accounts", () => {
    const derived = normalizeQiniuSnapshot(
      rawPayload({
        respackList: {
          records: [pack({ total_amount: "1,000", used_amount: "250.5" })],
          total: 1,
          loaded: 1,
        },
      }),
      FETCHED_AT,
    );
    expect(derived.bucket).toMatchObject({ limit: 1000, used: 250.5, remaining: 749.5 });

    const empty = normalizeQiniuSnapshot(
      rawPayload({
        respackList: { records: [], total: 0, loaded: 0 },
        monthOverview: { records: [], total: 0, loaded: 0 },
      }),
      FETCHED_AT,
    );
    expect(empty).toMatchObject({
      totalPacks: 0,
      activePacks: 0,
      inUsePacks: 0,
      expiringSoonPacks: 0,
      monthOverview: [],
      warnings: [],
      account: { isPaidUser: null },
    });
    expect(empty.bucket).toMatchObject({ limit: 0, used: 0, remaining: 0 });
  });

  it("adds warnings for month overview failures, partial pagination and invalid month payload", () => {
    const partial = normalizeQiniuSnapshot(
      rawPayload({
        respackList: { records: [pack()], total: 5, loaded: 1 },
        monthOverview: null,
        monthOverviewError: "七牛云控制台接口请求失败（HTTP 503）。",
      }),
      FETCHED_AT,
    );
    expect(partial.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("资源包共 5 个"),
        expect.stringContaining("当月资源包用量暂不可用"),
      ]),
    );

    const badMonth = normalizeQiniuSnapshot(
      rawPayload({ monthOverview: { unexpected: true } }),
      FETCHED_AT,
    );
    expect(badMonth.monthOverview).toEqual([]);
    expect(badMonth.warnings.some((warning) => warning.includes("当月资源包用量接口返回格式异常"))).toBe(true);
  });

  it("rejects a malformed respack list payload", () => {
    const error = (() => {
      try {
        normalizeQiniuSnapshot(rawPayload({ respackList: { unexpected: true } }), FETCHED_AT);
      } catch (reason) {
        return reason;
      }
      return null;
    })();
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: "UPSTREAM_INVALID_RESPONSE" });
  });
});
