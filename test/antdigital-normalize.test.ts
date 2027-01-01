import { describe, expect, it } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import { normalizeAntDigitalSnapshot } from "../src/providers/antdigital/normalize.js";

const FETCHED_AT = new Date("2027-01-01T07:00:00.000Z");

function rawPayload(overrides: Record<string, unknown> = {}) {
  return {
    userInfo: { userId: "u1", tenantId: "t1", name: "测试用户", loginName: "tester" },
    overview: {
      totalCredit: 328750,
      totalRemainingCredit: 73200,
      totalConsumedCredit: 243150,
      monthlyConsumedCredit: 61420,
      activePackages: [
        {
          packageCode: "coding_plan_free_20",
          packageDisplayName: "免费体验套餐",
          remainingCredit: 33200,
          totalCredit: 78125,
          expireDays: 42,
        },
      ],
      nearestExpireDays: 14,
      nearestExpirePackageName: "入门套餐",
    },
    packages: {
      packages: [
        {
          instanceUniqueId: "pkg-1",
          packageCode: "coding_plan_free_20",
          packageName: "token_plan_agent_free_20",
          packageDisplayName: "免费体验套餐",
          status: "active",
          sourceType: "FREE_TRIAL",
          totalCredit: 78125,
          remainingCredit: 33200,
          usedCredit: 44925,
          effectiveTime: "2027-01-01 10:00:00",
          expireTime: "2027-02-15 10:00:00",
          expireDays: 42,
          isCurrentDeducting: true,
        },
        {
          instanceUniqueId: "pkg-2",
          packageCode: "coding_plan_pro_80",
          packageName: "token_plan_agent_pro_80",
          packageDisplayName: "专业套餐",
          status: "exhausted",
          sourceType: "PURCHASE",
          totalCredit: 250625,
          remainingCredit: 40000,
          expireTime: "2027-01-31",
          expireDays: 30,
        },
      ],
    },
    packagesError: null,
    ...overrides,
  };
}

describe("normalizeAntDigitalSnapshot", () => {
  it("normalizes overview, account and package details", () => {
    const snapshot = normalizeAntDigitalSnapshot(rawPayload(), FETCHED_AT);

    expect(snapshot).toMatchObject({
      provider: "antdigital",
      providerLabel: "蚂蚁数科 MaaS",
      fetchedAt: "2027-01-01T07:00:00.000Z",
      account: { userId: "u1", tenantId: "t1", displayName: "测试用户", isPaidUser: true },
      bucket: {
        key: "antdigital:credits",
        label: "蚂蚁数科可用 Credits",
        category: "included_allowance",
        unit: "Credits",
        window: { type: "none" },
        limit: 328750,
        used: 243150,
        remaining: 73200,
        source: "web_session",
        confidence: "exact",
        observedAt: "2027-01-01T07:00:00.000Z",
      },
      totalCredit: 328750,
      totalRemainingCredit: 73200,
      totalConsumedCredit: 243150,
      monthlyConsumedCredit: 61420,
      activePackageCount: 1,
      nearestExpireDays: 14,
      nearestExpirePackageName: "入门套餐",
      warnings: [],
    });

    expect(
      normalizeAntDigitalSnapshot(rawPayload(), FETCHED_AT, "playwright").bucket,
    ).toMatchObject({ source: "playwright" });

    expect(snapshot.packages).toHaveLength(2);
    expect(snapshot.packages[0]).toMatchObject({
      id: "pkg-1",
      label: "免费体验套餐",
      packageCode: "coding_plan_free_20",
      sourceType: "FREE_TRIAL",
      status: "ACTIVE",
      total: 78125,
      used: 44925,
      remaining: 33200,
      expiresAt: "2027-02-15T02:00:00.000Z",
      isCurrentDeducting: true,
    });
    expect(snapshot.packages[1]).toMatchObject({
      id: "pkg-2",
      label: "专业套餐",
      status: "EXHAUSTED",
      used: 210625,
      expiresAt: "2027-01-31",
    });
  });

  it("falls back to overview active packages when packages fail", () => {
    const snapshot = normalizeAntDigitalSnapshot(
      rawPayload({
        packages: null,
        packagesError: "蚂蚁数科 MaaS 接口请求失败（HTTP 503）。",
      }),
      FETCHED_AT,
    );

    expect(snapshot.packages).toHaveLength(1);
    expect(snapshot.packages[0]).toMatchObject({
      id: "coding_plan_free_20",
      label: "免费体验套餐",
      status: "ACTIVE",
      total: 78125,
      remaining: 33200,
      used: 44925,
      expireDays: 42,
      isCurrentDeducting: false,
    });
    expect(snapshot.warnings).toEqual([
      "套餐包明细暂不可用：蚂蚁数科 MaaS 接口请求失败（HTTP 503）。",
    ]);
  });

  it("parses numeric strings and derives missing remaining/consumed values", () => {
    const snapshot = normalizeAntDigitalSnapshot(
      rawPayload({
        overview: {
          total_credit: "1000",
          monthly_consumed_credit: "120.5",
          activePackages: [],
        },
      }),
      FETCHED_AT,
    );
    expect(snapshot.totalCredit).toBe(1000);
    expect(snapshot.totalRemainingCredit).toBe(0);
    expect(snapshot.totalConsumedCredit).toBeNull();
    expect(snapshot.monthlyConsumedCredit).toBe(120.5);
    expect(snapshot.packages).toHaveLength(2);
  });

  it("rejects an overview without any credits fields", () => {
    const error = (() => {
      try {
        normalizeAntDigitalSnapshot(
          rawPayload({ overview: { activePackages: [] } }),
          FETCHED_AT,
        );
      } catch (reason) {
        return reason;
      }
      return null;
    })();
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: "UPSTREAM_INVALID_RESPONSE" });
  });
});
