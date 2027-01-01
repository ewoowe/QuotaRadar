import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import type { ProviderSnapshot } from "../src/providers/types.js";
import { buildWorkBuddySnapshotFromIngest } from "../src/providers/workbuddy/ingest.js";
import { normalizeWorkBuddySnapshot } from "../src/providers/workbuddy/normalize.js";
import { QuotaService } from "../src/providers/workbuddy/service.js";
import {
  TEST_NOW,
  createFreeAccounts,
  createPaidAccounts,
  createSummaryData,
} from "./fixtures/workbuddy.js";

function buildSnapshot(): ProviderSnapshot {
  return normalizeWorkBuddySnapshot({
    summary: createSummaryData(),
    freeAccounts: createFreeAccounts(),
    paidAccounts: createPaidAccounts(),
    fetchedAt: TEST_NOW,
    warnings: [],
  });
}

function cookieSource(cookie: string | null) {
  return {
    getCookie: async () => cookie,
    describe: () => "test-cookie-source",
  };
}

describe("QuotaService", () => {
  it("returns not_configured without calling the provider when no cookie exists", async () => {
    const fetcher = { fetchQuota: vi.fn(async () => buildSnapshot()) };
    const service = new QuotaService({
      cookieSource: cookieSource(null),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(TEST_NOW),
    });

    const envelope = await service.getQuota();

    expect(envelope).toMatchObject({
      status: "not_configured",
      snapshot: null,
      stale: false,
      cached: false,
      error: { code: "WORKBUDDY_NOT_CONFIGURED" },
    });
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();
  });

  it("reports a readable error when the cookie file cannot be read", async () => {
    const service = new QuotaService({
      cookieSource: {
        getCookie: async () => {
          throw new Error("EACCES");
        },
        describe: () => "broken-file",
      },
      fetcher: { fetchQuota: vi.fn(async () => buildSnapshot()) },
      cacheTtlMs: 60_000,
      now: () => new Date(TEST_NOW),
    });

    const envelope = await service.getQuota();

    expect(envelope).toMatchObject({
      status: "error",
      snapshot: null,
      error: { code: "WORKBUDDY_COOKIE_READ_FAILED" },
    });
  });

  it("caches a successful result and bypasses the cache on force refresh", async () => {
    let now = new Date(TEST_NOW);
    const fetcher = { fetchQuota: vi.fn(async () => buildSnapshot()) };
    const service = new QuotaService({
      cookieSource: cookieSource("session=test"),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => now,
    });

    const first = await service.getQuota();
    expect(first).toMatchObject({ status: "ok", cached: false, stale: false });
    expect(first.snapshot?.bucket.remaining).toBe(2860);

    const second = await service.getQuota();
    expect(second).toMatchObject({ status: "ok", cached: true, stale: false });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(1);

    now = new Date(now.getTime() + 60_001);
    const afterExpiry = await service.getQuota();
    expect(afterExpiry.cached).toBe(false);
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);

    const forced = await service.getQuota({ force: true });
    expect(forced.cached).toBe(false);
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(3);
  });

  it("clears the cache and returns auth_required when the session expires", async () => {
    let mode: "ok" | "auth" = "ok";
    const fetcher = {
      fetchQuota: vi.fn(async () => {
        if (mode === "auth") {
          throw new ProviderError("AUTH_REQUIRED", "WorkBuddy 登录态已失效。", {
            httpStatus: 401,
            retryable: false,
          });
        }
        return buildSnapshot();
      }),
    };
    const service = new QuotaService({
      cookieSource: cookieSource("session=test"),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(TEST_NOW),
    });

    expect((await service.getQuota()).status).toBe("ok");

    mode = "auth";
    const expired = await service.getQuota({ force: true });
    expect(expired).toMatchObject({
      status: "auth_required",
      snapshot: null,
      stale: false,
      cached: false,
      error: { code: "WORKBUDDY_AUTH_REQUIRED" },
    });

    const retried = await service.getQuota();
    expect(retried.status).toBe("auth_required");
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(3);
  });

  it("keeps the last successful snapshot as stale when a refresh fails", async () => {
    let fail = false;
    const fetcher = {
      fetchQuota: vi.fn(async () => {
        if (fail) {
          throw new ProviderError("UPSTREAM_HTTP_ERROR", "WorkBuddy 接口请求失败（HTTP 502）。", {
            httpStatus: 502,
          });
        }
        return buildSnapshot();
      }),
    };
    const service = new QuotaService({
      cookieSource: cookieSource("session=test"),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(TEST_NOW),
    });

    const first = await service.getQuota();
    expect(first.status).toBe("ok");

    fail = true;
    const failed = await service.getQuota({ force: true });
    expect(failed).toMatchObject({
      status: "error",
      stale: true,
      cached: false,
      snapshot: first.snapshot,
      error: { code: "WORKBUDDY_UPSTREAM_HTTP_ERROR" },
    });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);

    const cached = await service.getQuota();
    expect(cached).toMatchObject({ status: "ok", cached: true });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight request between concurrent callers", async () => {
    let release: ((snapshot: ProviderSnapshot) => void) | undefined;
    const fetcher = {
      fetchQuota: vi.fn(
        () =>
          new Promise<ProviderSnapshot>((resolve) => {
            release = resolve;
          }),
      ),
    };
    const service = new QuotaService({
      cookieSource: cookieSource("session=test"),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(TEST_NOW),
    });

    const first = service.getQuota();
    const second = service.getQuota({ force: true });

    await vi.waitFor(() => {
      expect(fetcher.fetchQuota).toHaveBeenCalledTimes(1);
    });

    release?.(buildSnapshot());
    const [firstEnvelope, secondEnvelope] = await Promise.all([first, second]);

    expect(firstEnvelope.status).toBe("ok");
    expect(secondEnvelope).toBe(firstEnvelope);
    expect(secondEnvelope.cached).toBe(false);
  });

  it("prefers an ingested browser snapshot and never falls back to cookie fetching", async () => {
    let now = new Date(TEST_NOW);
    const fetcher = {
      fetchQuota: vi.fn(async () => {
        throw new ProviderError("AUTH_REQUIRED", "should not be called");
      }),
    };
    const getCookie = vi.fn(async () => "session=test");
    const service = new QuotaService({
      cookieSource: { getCookie, describe: () => "test-cookie-source" },
      fetcher,
      cacheTtlMs: 60_000,
      now: () => now,
    });

    const ingested = buildWorkBuddySnapshotFromIngest(
      {
        summary: { code: 0, data: createSummaryData() },
        freePackages: { code: 0, data: { Accounts: createFreeAccounts() } },
        paidPackages: { code: 0, data: { Accounts: createPaidAccounts() } },
      },
      TEST_NOW,
    );

    const accepted = service.acceptIngestedSnapshot(ingested);
    expect(accepted).toMatchObject({
      status: "ok",
      cached: false,
      stale: false,
      snapshot: { bucket: { source: "browser_extension", remaining: 2860 } },
    });

    const first = await service.getQuota();
    expect(first).toMatchObject({ status: "ok", cached: true, stale: false });
    expect(first.snapshot).toBe(ingested);

    const forced = await service.getQuota({ force: true });
    expect(forced).toMatchObject({ status: "ok", cached: true });
    expect(forced.snapshot).toBe(ingested);

    expect(getCookie).not.toHaveBeenCalled();
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();

    now = new Date(now.getTime() + 10 * 60_000 + 1);
    const stale = await service.getQuota();
    expect(stale).toMatchObject({ status: "ok", stale: true });
    expect(stale.snapshot).toBe(ingested);
  });
});
