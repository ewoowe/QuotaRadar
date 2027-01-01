import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import type { DeepSeekSnapshot } from "../src/providers/types.js";
import type { QuotaEnvelope } from "../src/core/types.js";
import { DeepSeekService } from "../src/providers/deepseek/service.js";

const NOW = new Date("2026-12-31T04:00:00.000Z");
const KEY = "sk-test-deepseek";

const BALANCE_RESPONSE = {
  is_available: true,
  balance_infos: [
    {
      currency: "CNY",
      total_balance: "110.00",
      granted_balance: "10.00",
      topped_up_balance: "100.00",
    },
  ],
};

function keySource(key: string | null) {
  return { getApiKey: async () => key, describe: () => "test-key-source" };
}

describe("DeepSeekService", () => {
  it("returns not_configured without calling DeepSeek when no API key exists", async () => {
    const fetcher = { fetchBalance: vi.fn(async () => BALANCE_RESPONSE) };
    const service = new DeepSeekService({
      apiKeySource: keySource(null),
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
      error: { code: "DEEPSEEK_NOT_CONFIGURED" },
    });
    expect(fetcher.fetchBalance).not.toHaveBeenCalled();
  });

  it("reports a readable error when the key file cannot be read", async () => {
    const service = new DeepSeekService({
      apiKeySource: {
        getApiKey: async () => {
          throw new Error("EACCES");
        },
        describe: () => "broken-file",
      },
      fetcher: { fetchBalance: vi.fn(async () => BALANCE_RESPONSE) },
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });

    const envelope = await service.getQuota();
    expect(envelope).toMatchObject({
      status: "error",
      snapshot: null,
      error: { code: "DEEPSEEK_KEY_READ_FAILED" },
    });
  });

  it("caches a successful balance and bypasses cache on force refresh", async () => {
    let now = new Date(NOW);
    const fetcher = { fetchBalance: vi.fn(async () => BALANCE_RESPONSE) };
    const service = new DeepSeekService({
      apiKeySource: keySource(KEY),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => now,
    });

    const first = await service.getQuota();
    expect(first).toMatchObject({
      status: "ok",
      cached: false,
      snapshot: {
        provider: "deepseek",
        primaryCurrency: "CNY",
        bucket: { remaining: 110, unit: "CNY", source: "official_api" },
      },
    });
    expect(fetcher.fetchBalance).toHaveBeenCalledWith(KEY);

    const second = await service.getQuota();
    expect(second).toMatchObject({ status: "ok", cached: true });
    expect(fetcher.fetchBalance).toHaveBeenCalledTimes(1);

    now = new Date(now.getTime() + 60_001);
    const afterTtl = await service.getQuota();
    expect(afterTtl.cached).toBe(false);
    expect(fetcher.fetchBalance).toHaveBeenCalledTimes(2);

    const forced = await service.getQuota({ force: true });
    expect(forced.cached).toBe(false);
    expect(fetcher.fetchBalance).toHaveBeenCalledTimes(3);
  });

  it("clears the cache on auth_required", async () => {
    let mode: "ok" | "auth" = "ok";
    const fetcher = {
      fetchBalance: vi.fn(async () => {
        if (mode === "auth") {
          throw new ProviderError("AUTH_REQUIRED", "DeepSeek API Key 无效或无权限。", {
            httpStatus: 401,
            retryable: false,
          });
        }
        return BALANCE_RESPONSE;
      }),
    };
    const service = new DeepSeekService({
      apiKeySource: keySource(KEY),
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
      error: { code: "DEEPSEEK_AUTH_REQUIRED" },
    });

    const retried = await service.getQuota();
    expect(retried.status).toBe("auth_required");
    expect(fetcher.fetchBalance).toHaveBeenCalledTimes(3);
  });

  it("keeps the last successful balance as stale fallback on upstream errors", async () => {
    let fail = false;
    const fetcher = {
      fetchBalance: vi.fn(async () => {
        if (fail) {
          throw new ProviderError("UPSTREAM_HTTP_ERROR", "DeepSeek 接口请求失败（HTTP 503）。", {
            httpStatus: 503,
          });
        }
        return BALANCE_RESPONSE;
      }),
    };
    const service = new DeepSeekService({
      apiKeySource: keySource(KEY),
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });

    const first = await service.getQuota();
    expect(first.status).toBe("ok");
    const firstSnapshot = first.snapshot as DeepSeekSnapshot;

    fail = true;
    const failed: QuotaEnvelope = await service.getQuota({ force: true });
    expect(failed).toMatchObject({
      status: "error",
      stale: true,
      cached: false,
      snapshot: firstSnapshot,
      error: { code: "DEEPSEEK_UPSTREAM_HTTP_ERROR" },
    });
    expect(fetcher.fetchBalance).toHaveBeenCalledTimes(2);

    const cached = await service.getQuota();
    expect(cached).toMatchObject({ status: "ok", cached: true });
    expect(fetcher.fetchBalance).toHaveBeenCalledTimes(2);
  });
});
