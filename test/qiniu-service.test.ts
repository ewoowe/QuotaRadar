import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import type { QiniuSnapshot } from "../src/providers/types.js";
import type { QuotaEnvelope } from "../src/core/types.js";
import { QiniuService } from "../src/providers/qiniu/service.js";

const NOW = new Date("2027-01-01T07:00:00.000Z");
const COOKIE = "session=test-qiniu";

function rawPayload() {
  return {
    respackList: {
      records: [
        {
          unique_key: "pack-1",
          respack_name: "标准存储资源包",
          total_amount: 100,
          used_amount: 40,
          respack_unit: "GB",
          status: "RESPACK_STATUS_IN_USE",
          expiration_end: 1768435200,
          item_name: "标准存储",
        },
      ],
      total: 1,
      loaded: 1,
    },
    monthOverview: {
      records: [
        {
          unique_key: "month-1",
          item_name: "标准存储",
          respack_unit: "GB",
          total_surplus: 60,
          month_used: 40,
          month_remain: 60,
        },
      ],
      total: 1,
      loaded: 1,
    },
    monthOverviewError: null,
  };
}

function cookieSource(cookie: string | null) {
  return { getCookie: async () => cookie, describe: () => "test-cookie-source" };
}

describe("QiniuService", () => {
  it("returns not_configured without calling Qiniu when no cookie exists", async () => {
    const fetcher = { fetchQuota: vi.fn(async () => rawPayload()) };
    const service = new QiniuService({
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
      error: { code: "QINIU_NOT_CONFIGURED" },
    });
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();
  });

  it("reports a readable error when the cookie file cannot be read", async () => {
    const service = new QiniuService({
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
      error: { code: "QINIU_COOKIE_READ_FAILED" },
    });
  });

  it("caches a successful quota and bypasses cache on force refresh", async () => {
    let now = new Date(NOW);
    const fetcher = { fetchQuota: vi.fn(async () => rawPayload()) };
    const service = new QiniuService({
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
        provider: "qiniu",
        bucket: { remaining: 60, limit: 100, used: 40, source: "web_session" },
        totalPacks: 1,
        activePacks: 1,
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
          throw new ProviderError("AUTH_REQUIRED", "七牛云登录态已失效或 Cookie 无效。", {
            httpStatus: 401,
            retryable: false,
          });
        }
        return rawPayload();
      }),
    };
    const service = new QiniuService({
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
      error: { code: "QINIU_AUTH_REQUIRED" },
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
          throw new ProviderError("UPSTREAM_HTTP_ERROR", "七牛云控制台接口请求失败（HTTP 503）。", {
            httpStatus: 503,
          });
        }
        return rawPayload();
      }),
    };
    const service = new QiniuService({
      cookieSource: cookieSource(COOKIE),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });

    const first = await service.getQuota();
    expect(first.status).toBe("ok");
    const firstSnapshot = first.snapshot as QiniuSnapshot;

    fail = true;
    const failed: QuotaEnvelope = await service.getQuota({ force: true });
    expect(failed).toMatchObject({
      status: "error",
      stale: true,
      cached: false,
      snapshot: firstSnapshot,
      error: { code: "QINIU_UPSTREAM_HTTP_ERROR" },
    });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);

    const cached = await service.getQuota();
    expect(cached).toMatchObject({ status: "ok", cached: true });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);
  });

  it("accepts Playwright snapshots with priority and marks them stale after the ingest window", async () => {
    let now = new Date(NOW);
    const fetcher = { fetchQuota: vi.fn(async () => rawPayload()) };
    const service = new QiniuService({
      cookieSource: cookieSource(COOKIE),
      fetcher,
      cacheTtlMs: 60_000,
      ingestStaleAfterMs: 10 * 60_000,
      now: () => now,
    });
    const snapshot = {
      provider: "qiniu",
      providerLabel: "七牛云",
      account: { isPaidUser: true, userId: null, displayName: null },
      bucket: {
        key: "qiniu:respack:GB",
        category: "included_allowance",
        unit: "GB",
        limit: 100,
        used: 40,
        remaining: 60,
        source: "playwright",
        confidence: "exact",
      },
      fetchedAt: now.toISOString(),
      totalPacks: 1,
      activePacks: 1,
      inUsePacks: 1,
      expiringSoonPacks: 0,
      primaryUnit: "GB",
      packs: [],
      monthOverview: [],
      warnings: [],
      sourceNote: "test",
    } as unknown as QiniuSnapshot;

    const accepted = service.acceptSnapshot(snapshot);
    expect(accepted).toMatchObject({ status: "ok", cached: false, stale: false });
    expect(service.peekSnapshot()).toBe(snapshot);

    const first = await service.getQuota();
    expect(first).toMatchObject({ status: "ok", cached: true, stale: false, snapshot });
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
