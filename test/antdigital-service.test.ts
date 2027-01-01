import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import type { AntDigitalSnapshot } from "../src/providers/types.js";
import type { QuotaEnvelope } from "../src/core/types.js";
import { AntDigitalService } from "../src/providers/antdigital/service.js";

const NOW = new Date("2027-01-01T07:00:00.000Z");
const COOKIE = "session=test-antdigital";

function rawPayload() {
  return {
    userInfo: { userId: "u1", tenantId: "t1", name: "测试用户" },
    overview: {
      totalCredit: 1000,
      totalRemainingCredit: 400,
      totalConsumedCredit: 600,
      monthlyConsumedCredit: 250,
      activePackages: [
        {
          packageCode: "coding_plan_pro_80",
          packageDisplayName: "专业套餐",
          totalCredit: 1000,
          remainingCredit: 400,
          expireDays: 20,
        },
      ],
      nearestExpireDays: 20,
      nearestExpirePackageName: "专业套餐",
    },
    packages: {
      packages: [
        {
          instanceUniqueId: "pkg-1",
          packageCode: "coding_plan_pro_80",
          packageDisplayName: "专业套餐",
          status: "ACTIVE",
          sourceType: "PURCHASE",
          totalCredit: 1000,
          remainingCredit: 400,
          usedCredit: 600,
        },
      ],
    },
    packagesError: null,
  };
}

function cookieSource(cookie: string | null) {
  return { getCookie: async () => cookie, describe: () => "test-cookie-source" };
}

describe("AntDigitalService", () => {
  it("returns not_configured without calling MaaS when no cookie exists", async () => {
    const fetcher = { fetchQuota: vi.fn(async () => rawPayload()) };
    const service = new AntDigitalService({
      cookieSource: cookieSource(null),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });

    const envelope = await service.getQuota();
    expect(envelope).toMatchObject({
      status: "not_configured",
      snapshot: null,
      stale: false,
      cached: false,
      error: { code: "ANTDIGITAL_NOT_CONFIGURED" },
    });
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();
  });

  it("reports a readable error when the cookie file cannot be read", async () => {
    const service = new AntDigitalService({
      cookieSource: {
        getCookie: async () => {
          throw new Error("EACCES");
        },
        describe: () => "broken-file",
      },
      fetcher: { fetchQuota: vi.fn(async () => rawPayload()) },
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });

    const envelope = await service.getQuota();
    expect(envelope).toMatchObject({
      status: "error",
      snapshot: null,
      error: { code: "ANTDIGITAL_COOKIE_READ_FAILED" },
    });
  });

  it("caches a successful quota and bypasses cache on force refresh", async () => {
    let now = new Date(NOW);
    const fetcher = { fetchQuota: vi.fn(async () => rawPayload()) };
    const service = new AntDigitalService({
      cookieSource: cookieSource(COOKIE),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => now,
    });

    const first = await service.getQuota();
    expect(first).toMatchObject({
      status: "ok",
      cached: false,
      snapshot: {
        provider: "antdigital",
        bucket: { remaining: 400, limit: 1000, used: 600, source: "web_session" },
        monthlyConsumedCredit: 250,
      },
    });
    expect(fetcher.fetchQuota).toHaveBeenCalledWith(COOKIE);

    const second = await service.getQuota();
    expect(second).toMatchObject({ status: "ok", cached: true });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(1);

    now = new Date(now.getTime() + 60_001);
    const afterTtl = await service.getQuota();
    expect(afterTtl.cached).toBe(false);
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);

    const forced = await service.getQuota({ force: true });
    expect(forced.cached).toBe(false);
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(3);

    service.clearSnapshot();
    const afterClear = await service.getQuota();
    expect(afterClear.cached).toBe(false);
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(4);
  });

  it("clears the cache on auth_required so the dashboard returns to login", async () => {
    let mode: "ok" | "auth" = "ok";
    const fetcher = {
      fetchQuota: vi.fn(async () => {
        if (mode === "auth") {
          throw new ProviderError("AUTH_REQUIRED", "蚂蚁数科 MaaS 登录态已失效或 Cookie 无效。", {
            httpStatus: 403,
            retryable: false,
          });
        }
        return rawPayload();
      }),
    };
    const service = new AntDigitalService({
      cookieSource: cookieSource(COOKIE),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });

    expect((await service.getQuota()).status).toBe("ok");

    mode = "auth";
    const expired = await service.getQuota({ force: true });
    expect(expired).toMatchObject({
      status: "auth_required",
      snapshot: null,
      stale: false,
      cached: false,
      error: { code: "ANTDIGITAL_AUTH_REQUIRED" },
    });

    const retried = await service.getQuota();
    expect(retried.status).toBe("auth_required");
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(3);
  });

  it("keeps the last successful snapshot as stale fallback on upstream errors", async () => {
    let fail = false;
    const fetcher = {
      fetchQuota: vi.fn(async () => {
        if (fail) {
          throw new ProviderError("UPSTREAM_HTTP_ERROR", "蚂蚁数科 MaaS 接口请求失败（HTTP 503）。", {
            httpStatus: 503,
          });
        }
        return rawPayload();
      }),
    };
    const service = new AntDigitalService({
      cookieSource: cookieSource(COOKIE),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });

    const first = await service.getQuota();
    expect(first.status).toBe("ok");
    const firstSnapshot = first.snapshot as AntDigitalSnapshot;

    fail = true;
    const failed: QuotaEnvelope = await service.getQuota({ force: true });
    expect(failed).toMatchObject({
      status: "error",
      stale: true,
      cached: false,
      snapshot: firstSnapshot,
      error: { code: "ANTDIGITAL_UPSTREAM_HTTP_ERROR" },
    });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);

    const cached = await service.getQuota();
    expect(cached).toMatchObject({ status: "ok", cached: true });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);
  });

  it("accepts Playwright snapshots with priority and marks them stale after the ingest window", async () => {
    let now = new Date(NOW);
    const fetcher = { fetchQuota: vi.fn(async () => rawPayload()) };
    const service = new AntDigitalService({
      cookieSource: cookieSource(COOKIE),
      fetcher,
      cacheTtlMs: 60_000,
      ingestStaleAfterMs: 10 * 60_000,
      now: () => now,
    });
    const snapshot = {
      provider: "antdigital",
      providerLabel: "蚂蚁数科 MaaS",
      account: { userId: "u1", tenantId: "t1", displayName: "测试用户" },
      bucket: {
        key: "antdigital:credits",
        category: "included_allowance",
        unit: "Credits",
        limit: 1000,
        used: 600,
        remaining: 400,
        source: "playwright",
        confidence: "exact",
      },
      fetchedAt: now.toISOString(),
      warnings: [],
      sourceNote: "test",
    } as unknown as AntDigitalSnapshot;

    const accepted = service.acceptSnapshot(snapshot);
    expect(accepted).toMatchObject({ status: "ok", cached: false, stale: false });
    expect(service.peekSnapshot()).toBe(snapshot);

    const first = await service.getQuota();
    expect(first).toMatchObject({
      status: "ok",
      cached: true,
      stale: false,
      snapshot,
    });
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();

    now = new Date(now.getTime() + 10 * 60_001);
    const stale = await service.getQuota();
    expect(stale).toMatchObject({ status: "ok", cached: true, stale: true });
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();

    service.clearSnapshot();
    expect(service.peekSnapshot()).toBeNull();
    const refreshed = await service.getQuota({ force: true });
    expect(refreshed).toMatchObject({
      status: "ok",
      snapshot: { bucket: { source: "web_session" } },
    });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(1);
  });
});
