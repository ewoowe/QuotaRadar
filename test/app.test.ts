import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { ProviderError } from "../src/core/errors.js";
import type { ProviderSnapshot } from "../src/providers/types.js";
import type { QuotaFetcher } from "../src/providers/workbuddy/client.js";
import { normalizeWorkBuddySnapshot } from "../src/providers/workbuddy/normalize.js";
import type {
  PlaywrightController,
  PlaywrightStatus,
} from "../src/browser/types.js";
import { DeepSeekService } from "../src/providers/deepseek/service.js";
import { AntDigitalService } from "../src/providers/antdigital/service.js";
import { QiniuService } from "../src/providers/qiniu/service.js";
import { ArkService } from "../src/providers/ark/service.js";
import type { DoubaoWorkPlaywrightController } from "../src/providers/doubao-work/playwright.js";
import { DoubaoWorkService } from "../src/providers/doubao-work/service.js";
import { TraeService } from "../src/providers/trae/service.js";
import type { TraePlaywrightController } from "../src/providers/trae/playwright.js";
import type { QoderPlaywrightController } from "../src/providers/qoder/playwright.js";
import { QoderService } from "../src/providers/qoder/service.js";
import { normalizeQoderSnapshot } from "../src/providers/qoder/normalize.js";
import type { LoomyPlaywrightController } from "../src/providers/loomy/playwright.js";
import { LoomyService } from "../src/providers/loomy/service.js";
import { normalizeLoomySnapshot } from "../src/providers/loomy/normalize.js";
import { normalizeAntDigitalSnapshot } from "../src/providers/antdigital/normalize.js";
import { normalizeQiniuSnapshot } from "../src/providers/qiniu/normalize.js";
import { normalizeDoubaoWorkSnapshot } from "../src/providers/doubao-work/normalize.js";
import { normalizeTraeSnapshot } from "../src/providers/trae/normalize.js";
import { QuotaService } from "../src/providers/workbuddy/service.js";
import type { CookieSource } from "../src/providers/workbuddy/cookie.js";
import type { DeepSeekApiKeySource } from "../src/providers/deepseek/api-key.js";
import type { AntDigitalCookieSource } from "../src/providers/antdigital/cookie.js";
import type { AntDigitalPlaywrightController } from "../src/providers/antdigital/playwright.js";
import type { QiniuCookieSource } from "../src/providers/qiniu/cookie.js";
import type { QiniuPlaywrightController } from "../src/providers/qiniu/playwright.js";
import type { ArkCookieSource } from "../src/providers/ark/cookie.js";
import type { ArkPlaywrightController } from "../src/providers/ark/playwright.js";
import type { QoderCookieSource } from "../src/providers/qoder/cookie.js";
import type { DoubaoWorkCookieSource } from "../src/providers/doubao-work/cookie.js";
import type { LoomyCookieSource } from "../src/providers/loomy/cookie.js";
import {
  TEST_NOW,
  createFreeAccounts,
  createPaidAccounts,
  createSummaryData,
} from "./fixtures/workbuddy.js";

const openApps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()));
});

function buildSnapshot(): ProviderSnapshot {
  return normalizeWorkBuddySnapshot({
    summary: createSummaryData(),
    freeAccounts: createFreeAccounts(),
    paidAccounts: createPaidAccounts(),
    fetchedAt: TEST_NOW,
    warnings: [],
  });
}

function createTestApp(
  options: {
    cookie?: string | null;
    fetcher?: QuotaFetcher;
    playwright?: PlaywrightController;
    deepseek?: DeepSeekService;
    deepseekKeySource?: DeepSeekApiKeySource & { setApiKey?(value: string | null): void };
    antdigitalService?: AntDigitalService;
    antdigitalPlaywright?: AntDigitalPlaywrightController;
    antdigitalCookieSource?: AntDigitalCookieSource & {
      setCredential?(value: string | null): void;
    };
    qiniuService?: QiniuService;
    qiniuPlaywright?: QiniuPlaywrightController;
    qiniuCookieSource?: QiniuCookieSource & {
      setCredential?(value: string | null): void;
    };
    arkService?: ArkService;
    arkPlaywright?: ArkPlaywrightController;
    arkCookieSource?: ArkCookieSource & {
      setCredential?(value: string | null): void;
    };
    workbuddyCookieSource?: CookieSource;
    qoderCookieSource?: QoderCookieSource & { setCredential?(value: string | null): void };
    doubaoWorkCookieSource?: DoubaoWorkCookieSource & {
      setCredential?(value: string | null): void;
    };
    loomyCookieSource?: LoomyCookieSource & { setCredential?(value: string | null): void };
    traeService?: TraeService;
    traePlaywright?: TraePlaywrightController;
    qoderService?: QoderService;
    qoderPlaywright?: QoderPlaywrightController;
    doubaoWorkService?: DoubaoWorkService;
    doubaoWorkPlaywright?: DoubaoWorkPlaywrightController;
    loomyService?: LoomyService;
    loomyPlaywright?: LoomyPlaywrightController;
  } = {},
) {
  const config: AppConfig = {
    host: "127.0.0.1",
    port: 0,
    logLevel: "silent",
    cacheTtlMs: 60_000,
    playwrightHeadless: true,
    playwrightChannel: "chrome",
    playwrightExecutablePath: undefined,
    playwrightPollMs: 300_000,
    playwrightLoginTimeoutMs: 480_000,
    providers: {
      workbuddy: {
        profileDir: "/tmp/quota-radar-test-profile",
        credentialFile: "/tmp/quota-radar-test.cookie",
        credentialEnv: undefined,
      },
      deepseek: {
        credentialFile: "/tmp/quota-radar-test.deepseek",
        credentialEnv: undefined,
      },
      trae: { profileDir: "/tmp/quota-radar-test-trae-profile" },
      qoder: {
        profileDir: "/tmp/quota-radar-test-qoder-profile",
        credentialFile: "/tmp/quota-radar-test-qoder.cookie",
        credentialEnv: undefined,
      },
      loomy: {
        profileDir: "/tmp/quota-radar-test-loomy-profile",
        credentialFile: "/tmp/quota-radar-test-loomy.cookie",
        credentialEnv: undefined,
      },
      "doubao-work": {
        profileDir: "/tmp/quota-radar-test-doubao-work-profile",
        credentialFile: "/tmp/quota-radar-test-doubao-work.cookie",
        credentialEnv: undefined,
        headless: true,
      },
      antdigital: {
        profileDir: "/tmp/quota-radar-test-antdigital-profile",
        credentialFile: "/tmp/quota-radar-test-antdigital.cookie",
        credentialEnv: undefined,
      },
      qiniu: {
        profileDir: "/tmp/quota-radar-test-qiniu-profile",
        credentialFile: "/tmp/quota-radar-test-qiniu.cookie",
        credentialEnv: undefined,
      },
      ark: {
        profileDir: "/tmp/quota-radar-test-ark-profile",
        credentialFile: "/tmp/quota-radar-test-ark.cookie",
        credentialEnv: undefined,
      },
    },
  };
  const cookie = options.cookie === undefined ? "session=test" : options.cookie;
  let runtimeCookie: string | null | undefined = undefined;
  const defaultCookieSource: CookieSource = {
    getCookie: async () => (runtimeCookie === undefined ? cookie : runtimeCookie),
    describe: () => "test-cookie-source",
    setCredential: (value) => {
      runtimeCookie = value === null ? null : value;
    },
  };
  const workbuddyCookieSource = options.workbuddyCookieSource ?? defaultCookieSource;
  const fetcher = options.fetcher ?? { fetchQuota: vi.fn(async () => buildSnapshot()) };
  const quotaService = new QuotaService({
    cookieSource: workbuddyCookieSource,
    fetcher,
    cacheTtlMs: config.cacheTtlMs,
  });
  const providers: NonNullable<Parameters<typeof buildApp>[0]["providers"]> = {
    workbuddy: {
      service: quotaService,
      ...(options.playwright ? { browser: options.playwright } : {}),
      credentialSource: workbuddyCookieSource,
    },
  };
  if (options.deepseek || options.deepseekKeySource) {
    providers.deepseek = {
      service: options.deepseek,
      credentialSource: options.deepseekKeySource,
    };
  }
  if (options.antdigitalService || options.antdigitalPlaywright || options.antdigitalCookieSource) {
    providers.antdigital = {
      service: options.antdigitalService,
      browser: options.antdigitalPlaywright,
      credentialSource: options.antdigitalCookieSource,
    };
  }
  if (options.qiniuService || options.qiniuPlaywright || options.qiniuCookieSource) {
    providers.qiniu = {
      service: options.qiniuService,
      browser: options.qiniuPlaywright,
      credentialSource: options.qiniuCookieSource,
    };
  }
  if (options.arkService || options.arkPlaywright || options.arkCookieSource) {
    providers.ark = {
      service: options.arkService,
      browser: options.arkPlaywright,
      credentialSource: options.arkCookieSource,
    };
  }
  if (options.traeService || options.traePlaywright) {
    providers.trae = {
      service: options.traeService,
      browser: options.traePlaywright,
    };
  }
  if (options.qoderService || options.qoderPlaywright || options.qoderCookieSource) {
    providers.qoder = {
      service: options.qoderService,
      browser: options.qoderPlaywright,
      credentialSource: options.qoderCookieSource,
    };
  }
  if (options.doubaoWorkService || options.doubaoWorkPlaywright || options.doubaoWorkCookieSource) {
    providers["doubao-work"] = {
      service: options.doubaoWorkService,
      browser: options.doubaoWorkPlaywright,
      credentialSource: options.doubaoWorkCookieSource,
    };
  }
  if (options.loomyService || options.loomyPlaywright || options.loomyCookieSource) {
    providers.loomy = {
      service: options.loomyService,
      browser: options.loomyPlaywright,
      credentialSource: options.loomyCookieSource,
    };
  }
  const app = buildApp({ config, providers });
  openApps.push(app);
  return { app, fetcher };
}

function createTestDeepSeek() {
  return new DeepSeekService({
    apiKeySource: {
      getApiKey: async () => "sk-test-deepseek",
      describe: () => "test-deepseek-key",
    },
    fetcher: {
      fetchBalance: async () => ({
        is_available: true,
        balance_infos: [
          {
            currency: "CNY",
            total_balance: "110.00",
            granted_balance: "10.00",
            topped_up_balance: "100.00",
          },
        ],
      }),
    },
    cacheTtlMs: 60_000,
  });
}

function createAntDigitalRaw() {
  return {
    userInfo: { userId: "u-ant", tenantId: "t-ant", name: "测试用户" },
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
          instanceUniqueId: "d5d0ae1d-11c9-41b0-b76e-d77641be7a4e",
          packageCode: "coding_plan_free_20",
          packageName: "token_plan_agent_free_20",
          packageDisplayName: "免费体验套餐",
          status: "ACTIVE",
          sourceType: "FREE_TRIAL",
          totalCredit: 328750,
          remainingCredit: 73200,
          usedCredit: 65550,
          effectiveTime: "2027-01-01 10:00:00",
          expireTime: "2027-02-15 10:00:00",
          expireDays: 42,
          isCurrentDeducting: true,
        },
      ],
    },
    packagesError: null,
  };
}

function createTestAntDigital() {
  const cookieSource = {
    getCookie: vi.fn(async () => "session=ok"),
    describe: () => "test-antdigital-cookie",
  };
  return new AntDigitalService({
    cookieSource,
    fetcher: { fetchQuota: vi.fn(async () => createAntDigitalRaw()) },
    cacheTtlMs: 60_000,
  });
}

function createQiniuRaw() {
  return {
    respackList: {
      records: [
        {
          unique_key: "qn-pack-1",
          respack_name: "标准存储资源包",
          quantity: 1,
          total_amount: 100,
          used_amount: 40,
          respack_unit: "GB",
          status: "RESPACK_STATUS_IN_USE",
          expiration_start: 1798786800,
          expiration_end: 1799996400,
          policy: "CARRY_OVER_POLICY_BIND_TO_END",
          item_name: "标准存储",
          item_code: "storage_standard",
          zone_name: "华东-浙江",
          available_time: "全天",
          order_hash: "order-qn-1",
        },
        {
          unique_key: "qn-pack-2",
          respack_name: "CDN 流量包",
          total_amount: 50,
          used_amount: 0,
          respack_unit: "GB",
          status: "RESPACK_STATUS_UNUSED",
          item_name: "CDN 流量",
          order_hash: "order-qn-2",
        },
      ],
      total: 2,
      loaded: 2,
    },
    monthOverview: {
      records: [
        {
          unique_key: "qn-month-1",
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
  };
}

function createTestQiniu() {
  const cookieSource = {
    getCookie: vi.fn(async () => "session=ok"),
    describe: () => "test-qiniu-cookie",
  };
  return new QiniuService({
    cookieSource,
    fetcher: { fetchQuota: vi.fn(async () => createQiniuRaw()) },
    cacheTtlMs: 60_000,
  });
}

function createFakePlaywright() {
  let status: PlaywrightStatus = {
    loggedIn: false,
    loginState: "idle",
    loginActive: false,
    syncing: false,
    message: null,
    error: null,
    hasScreenshot: false,
    screenshotVersion: null,
    lastSyncAt: null,
    lastError: null,
    pollSeconds: 300,
    headless: true,
    updatedAt: TEST_NOW.toISOString(),
  };
  const screenshot = { buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]), version: 4 };

  const controller = {
    getStatus: vi.fn(() => status),
    startLogin: vi.fn(async (options: { reset?: boolean } = {}) => {
      status = {
        ...status,
        loginState: "waiting_login",
        loginActive: true,
        hasScreenshot: true,
        screenshotVersion: 4,
        message: options.reset ? "扫码登录" : "刷新二维码",
        error: null,
      };
      return status;
    }),
    cancelLogin: vi.fn(async () => {
      status = {
        ...status,
        loginState: "idle",
        loginActive: false,
        hasScreenshot: false,
        screenshotVersion: null,
        message: null,
      };
      return status;
    }),
    getScreenshot: vi.fn((): { buffer: Buffer; version: number } | null => screenshot),
    syncNow: vi.fn(async () => ({
      status: "ok" as const,
      snapshot: buildSnapshot(),
      stale: false,
      cached: false,
      checkedAt: TEST_NOW.toISOString(),
      error: null,
    })),
    startAutoSync: vi.fn(),
    close: vi.fn(async () => undefined),
  } satisfies PlaywrightController;

  return { controller, getStatus: () => status };
}

describe("QuotaRadar HTTP app", () => {
  it("serves the dashboard and static assets with security headers", async () => {
    const { app } = createTestApp();

    const index = await app.inject({ method: "GET", url: "/" });
    expect(index.statusCode).toBe(200);
    expect(index.headers["content-type"]).toContain("text/html");
    expect(index.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(index.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(index.headers["x-content-type-options"]).toBe("nosniff");
    expect(index.headers["x-frame-options"]).toBe("DENY");
    expect(index.body).toContain("QuotaRadar");

    const script = await app.inject({ method: "GET", url: "/app.js" });
    expect(script.statusCode).toBe(200);
    expect(script.headers["content-type"]).toContain("text/javascript");

    const themeInit = await app.inject({ method: "GET", url: "/theme-init.js" });
    expect(themeInit.statusCode).toBe(200);
    expect(themeInit.headers["content-type"]).toContain("text/javascript");
    expect(themeInit.body).toContain("prefers-color-scheme: dark");

    const styles = await app.inject({ method: "GET", url: "/styles.css" });
    expect(styles.statusCode).toBe(200);
    expect(styles.headers["content-type"]).toContain("text/css");
  });

  it("does not expose project files through the static routes", async () => {
    const { app } = createTestApp();

    const packageJson = await app.inject({ method: "GET", url: "/package.json" });
    expect(packageJson.statusCode).toBe(404);

    const traversal = await app.inject({ method: "GET", url: "/..%2Fpackage.json" });
    expect(traversal.statusCode).toBe(404);
  });

  it("returns quota envelopes, caches GET responses and force-refreshes on POST", async () => {
    const fetcher = { fetchQuota: vi.fn(async () => buildSnapshot()) };
    const { app } = createTestApp({ fetcher });

    const first = await app.inject({ method: "GET", url: "/api/quota" });
    expect(first.statusCode).toBe(200);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(JSON.parse(first.body)).toMatchObject({
      status: "ok",
      cached: false,
      stale: false,
    });
    expect(JSON.parse(first.body).snapshot.bucket.remaining).toBe(2860);

    const second = await app.inject({ method: "GET", url: "/api/quota" });
    expect(JSON.parse(second.body)).toMatchObject({ status: "ok", cached: true });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(1);

    const refresh = await app.inject({ method: "POST", url: "/api/quota/refresh" });
    expect(refresh.statusCode).toBe(200);
    expect(JSON.parse(refresh.body)).toMatchObject({ status: "ok", cached: false });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(2);
  });

  it("returns not_configured when no WorkBuddy cookie is available", async () => {
    const fetcher = { fetchQuota: vi.fn(async () => buildSnapshot()) };
    const { app } = createTestApp({ cookie: null, fetcher });

    const response = await app.inject({ method: "GET", url: "/api/quota" });
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      status: "not_configured",
      snapshot: null,
      error: { code: "WORKBUDDY_NOT_CONFIGURED" },
    });
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();
  });

  it("surfaces expired sessions as auth_required", async () => {
    const fetcher: QuotaFetcher = {
      fetchQuota: async () => {
        throw new ProviderError("AUTH_REQUIRED", "WorkBuddy 登录态已失效。", {
          httpStatus: 401,
          retryable: false,
        });
      },
    };
    const { app } = createTestApp({ fetcher });

    const response = await app.inject({ method: "GET", url: "/api/quota" });
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      status: "auth_required",
      snapshot: null,
      error: { code: "WORKBUDDY_AUTH_REQUIRED" },
    });
  });

  it("accepts a browser extension ingest and serves it without any cookie", async () => {
    const fetcher = {
      fetchQuota: vi.fn(async () => {
        throw new Error("cookie fetch must not be called when browser data was ingested");
      }),
    };
    const { app } = createTestApp({ cookie: null, fetcher });
    const payload = {
      summary: { code: 0, data: createSummaryData() },
      freePackages: { code: 0, data: { Accounts: createFreeAccounts() } },
      paidPackages: { code: 0, data: { Accounts: createPaidAccounts() } },
    };

    const ingest = await app.inject({
      method: "POST",
      url: "/api/ingest/workbuddy",
      headers: { origin: "chrome-extension://abcdefghijklmnop" },
      payload,
    });
    expect(ingest.statusCode).toBe(200);
    expect(ingest.headers["access-control-allow-origin"]).toBe(
      "chrome-extension://abcdefghijklmnop",
    );
    expect(JSON.parse(ingest.body)).toMatchObject({
      status: "ok",
      cached: false,
      snapshot: {
        bucket: { source: "browser_extension", remaining: 2860, limit: 4500 },
      },
    });

    const quota = await app.inject({ method: "GET", url: "/api/quota" });
    expect(JSON.parse(quota.body)).toMatchObject({
      status: "ok",
      cached: true,
      snapshot: { bucket: { source: "browser_extension", remaining: 2860 } },
    });

    const refresh = await app.inject({ method: "POST", url: "/api/quota/refresh" });
    expect(JSON.parse(refresh.body)).toMatchObject({
      status: "ok",
      snapshot: { bucket: { remaining: 2860 } },
    });
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();
  });

  it("allows ingest preflights only for the browser extension and workbuddy.cn origins", async () => {
    const { app } = createTestApp();

    const extensionPreflight = await app.inject({
      method: "OPTIONS",
      url: "/api/ingest/workbuddy",
      headers: { origin: "chrome-extension://abcdefghijklmnop" },
    });
    expect(extensionPreflight.statusCode).toBe(204);
    expect(extensionPreflight.headers["access-control-allow-origin"]).toBe(
      "chrome-extension://abcdefghijklmnop",
    );
    expect(extensionPreflight.headers["access-control-allow-methods"]).toContain("POST");

    const pagePreflight = await app.inject({
      method: "OPTIONS",
      url: "/api/ingest/workbuddy",
      headers: { origin: "https://www.workbuddy.cn" },
    });
    expect(pagePreflight.statusCode).toBe(204);
    expect(pagePreflight.headers["access-control-allow-origin"]).toBe(
      "https://www.workbuddy.cn",
    );

    const hostilePreflight = await app.inject({
      method: "OPTIONS",
      url: "/api/ingest/workbuddy",
      headers: { origin: "https://evil.example" },
    });
    expect(hostilePreflight.statusCode).toBe(403);

    const hostilePost = await app.inject({
      method: "POST",
      url: "/api/ingest/workbuddy",
      headers: { origin: "https://evil.example" },
      payload: {},
    });
    expect(hostilePost.statusCode).toBe(403);
    expect(JSON.parse(hostilePost.body)).toMatchObject({
      status: "error",
      snapshot: null,
      error: { code: "FORBIDDEN_ORIGIN" },
    });
  });

  it("rejects invalid ingest payloads without replacing the current snapshot", async () => {
    const { app } = createTestApp({ cookie: null });

    const bad = await app.inject({
      method: "POST",
      url: "/api/ingest/workbuddy",
      payload: { summary: { error: "invalid_token" } },
    });
    expect(bad.statusCode).toBe(400);
    expect(JSON.parse(bad.body)).toMatchObject({
      status: "error",
      snapshot: null,
      error: { code: "WORKBUDDY_INGEST_INVALID" },
    });

    const quota = await app.inject({ method: "GET", url: "/api/quota" });
    expect(JSON.parse(quota.body)).toMatchObject({
      status: "not_configured",
      snapshot: null,
    });
  });

  it("exposes Playwright login, QR screenshot, cancel and sync routes", async () => {
    const { controller, getStatus } = createFakePlaywright();
    const { app } = createTestApp({ playwright: controller });

    const status = await app.inject({ method: "GET", url: "/api/workbuddy/playwright/status" });
    expect(status.statusCode).toBe(200);
    expect(JSON.parse(status.body)).toMatchObject({
      loggedIn: false,
      loginState: "idle",
      pollSeconds: 300,
    });

    const started = await app.inject({
      method: "POST",
      url: "/api/workbuddy/playwright/login/start",
      payload: { reset: true },
    });
    expect(started.statusCode).toBe(200);
    expect(controller.startLogin).toHaveBeenCalledWith({ reset: true });
    expect(JSON.parse(started.body)).toMatchObject({
      loginState: "waiting_login",
      loginActive: true,
      hasScreenshot: true,
      screenshotVersion: 4,
    });
    expect(getStatus().message).toBe("扫码登录");

    const screenshot = await app.inject({
      method: "GET",
      url: "/api/workbuddy/playwright/login/screenshot",
    });
    expect(screenshot.statusCode).toBe(200);
    expect(screenshot.headers["content-type"]).toBe("image/png");
    expect(screenshot.headers["cache-control"]).toBe("no-store");
    expect(screenshot.rawPayload.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const cancelled = await app.inject({
      method: "POST",
      url: "/api/workbuddy/playwright/login/cancel",
    });
    expect(cancelled.statusCode).toBe(200);
    expect(controller.cancelLogin).toHaveBeenCalledTimes(1);
    expect(JSON.parse(cancelled.body)).toMatchObject({ loginState: "idle", loginActive: false });

    const synced = await app.inject({
      method: "POST",
      url: "/api/workbuddy/playwright/sync",
    });
    expect(synced.statusCode).toBe(200);
    expect(controller.syncNow).toHaveBeenCalledTimes(1);
    expect(JSON.parse(synced.body)).toMatchObject({
      status: "ok",
      cached: false,
      snapshot: { bucket: { remaining: 2860 } },
    });
  });

  it("returns 404 for the Playwright screenshot when no login session is active", async () => {
    const { controller } = createFakePlaywright();
    controller.getScreenshot.mockReturnValue(null);
    const { app } = createTestApp({ playwright: controller });

    const screenshot = await app.inject({
      method: "GET",
      url: "/api/workbuddy/playwright/login/screenshot",
    });
    expect(screenshot.statusCode).toBe(404);
  });

  it("keeps Playwright routes unregistered when no controller is provided", async () => {
    const { app } = createTestApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/workbuddy/playwright/status",
    });
    expect(response.statusCode).toBe(404);
  });

  it("serves DeepSeek official balance envelopes and force-refreshes on POST", async () => {
    const deepseek = createTestDeepSeek();
    const { app } = createTestApp({ deepseek });

    const first = await app.inject({ method: "GET", url: "/api/deepseek/quota" });
    expect(first.statusCode).toBe(200);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(JSON.parse(first.body)).toMatchObject({
      status: "ok",
      cached: false,
      stale: false,
      snapshot: {
        provider: "deepseek",
        bucket: {
          key: "deepseek:balance",
          category: "cash_balance",
          unit: "CNY",
          remaining: 110,
          limit: null,
          used: null,
          source: "official_api",
          confidence: "exact",
        },
        isAvailable: true,
        primaryCurrency: "CNY",
      },
    });

    const second = await app.inject({ method: "GET", url: "/api/deepseek/quota" });
    expect(JSON.parse(second.body)).toMatchObject({ status: "ok", cached: true });

    const refresh = await app.inject({ method: "POST", url: "/api/deepseek/refresh" });
    expect(refresh.statusCode).toBe(200);
    expect(JSON.parse(refresh.body)).toMatchObject({ status: "ok", cached: false });
  });

  it("does not register DeepSeek routes when no DeepSeek service is provided", async () => {
    const { app } = createTestApp();
    const response = await app.inject({ method: "GET", url: "/api/deepseek/quota" });
    expect(response.statusCode).toBe(404);
  });


  it("serves Ant Digital MaaS quota envelopes and force-refreshes on POST", async () => {
    const antdigitalService = createTestAntDigital();
    const { app } = createTestApp({ antdigitalService });

    const first = await app.inject({ method: "GET", url: "/api/antdigital/quota" });
    expect(first.statusCode).toBe(200);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(JSON.parse(first.body)).toMatchObject({
      status: "ok",
      cached: false,
      stale: false,
      snapshot: {
        provider: "antdigital",
        providerLabel: "蚂蚁数科 MaaS",
        account: { userId: "u-ant", tenantId: "t-ant", displayName: "测试用户" },
        bucket: {
          key: "antdigital:credits",
          category: "included_allowance",
          unit: "Credits",
          limit: 328750,
          used: 243150,
          remaining: 73200,
          source: "web_session",
          confidence: "exact",
        },
        totalCredit: 328750,
        totalRemainingCredit: 73200,
        totalConsumedCredit: 243150,
        monthlyConsumedCredit: 61420,
        activePackageCount: 1,
        nearestExpireDays: 14,
        nearestExpirePackageName: "入门套餐",
        packages: [
          {
            id: "d5d0ae1d-11c9-41b0-b76e-d77641be7a4e",
            label: "免费体验套餐",
            status: "ACTIVE",
            sourceType: "FREE_TRIAL",
            total: 328750,
            used: 65550,
            remaining: 73200,
            isCurrentDeducting: true,
          },
        ],
      },
    });

    const second = await app.inject({ method: "GET", url: "/api/antdigital/quota" });
    expect(JSON.parse(second.body)).toMatchObject({ status: "ok", cached: true });

    const refresh = await app.inject({ method: "POST", url: "/api/antdigital/refresh" });
    expect(refresh.statusCode).toBe(200);
    expect(JSON.parse(refresh.body)).toMatchObject({ status: "ok", cached: false });
  });

  it("does not register Ant Digital MaaS routes when no service is provided", async () => {
    const { app } = createTestApp();
    const quota = await app.inject({ method: "GET", url: "/api/antdigital/quota" });
    const cookie = await app.inject({
      method: "POST",
      url: "/api/antdigital/cookie",
      payload: { cookie: "session=ok" },
    });
    expect(quota.statusCode).toBe(404);
    expect(cookie.statusCode).toBe(404);
  });

  it("saves, validates, rejects and clears Ant Digital MaaS cookies through the dashboard routes", async () => {
    const { rm, readFile } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-antdigital.cookie";
    await rm(cookieFile, { force: true });
    let currentCookie: string | null = "session=old";
    const cookieSource = {
      getCookie: vi.fn(async () => currentCookie),
      describe: () => "test-antdigital-cookie",
      setCredential: vi.fn((value: string | null) => {
        currentCookie = value;
      }),
    };
    const fetchQuota = vi.fn(async (cookie: string) => {
      if (cookie.includes("session=bad")) {
        throw new ProviderError("AUTH_REQUIRED", "蚂蚁数科 MaaS 登录态已失效或 Cookie 无效。", {
          httpStatus: 403,
          retryable: false,
        });
      }
      return createAntDigitalRaw();
    });
    const antdigitalService = new AntDigitalService({
      cookieSource,
      fetcher: { fetchQuota },
      cacheTtlMs: 60_000,
    });
    const { app } = createTestApp({ antdigitalService, antdigitalCookieSource: cookieSource });

    const initial = await app.inject({ method: "GET", url: "/api/antdigital/quota" });
    expect(JSON.parse(initial.body).status).toBe("ok");

    const empty = await app.inject({
      method: "POST",
      url: "/api/antdigital/cookie",
      payload: { cookie: "   " },
    });
    expect(empty.statusCode).toBe(400);
    expect(JSON.parse(empty.body).error.code).toBe("ANTDIGITAL_COOKIE_EMPTY");

    const setCookie = await app.inject({
      method: "POST",
      url: "/api/antdigital/cookie",
      payload: {
        cookie: "session=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.antdigital.com; path=/; secure",
      },
    });
    expect(setCookie.statusCode).toBe(400);
    expect(JSON.parse(setCookie.body).error.code).toBe("ANTDIGITAL_COOKIE_INVALID");

    const invalidShape = await app.inject({
      method: "POST",
      url: "/api/antdigital/cookie",
      payload: { cookie: "not-a-cookie-header" },
    });
    expect(invalidShape.statusCode).toBe(400);
    expect(JSON.parse(invalidShape.body).error.code).toBe("ANTDIGITAL_COOKIE_INVALID");

    const saved = await app.inject({
      method: "POST",
      url: "/api/antdigital/cookie",
      payload: { cookie: "Cookie: session=new; alid=1" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "ok", snapshot: { provider: "antdigital" } },
    });
    expect(fetchQuota).toHaveBeenLastCalledWith("session=new; alid=1");
    expect(cookieSource.setCredential).toHaveBeenCalledWith("session=new; alid=1");
    expect(await readFile(cookieFile, "utf8")).toContain("session=new; alid=1");

    const expired = await app.inject({
      method: "POST",
      url: "/api/antdigital/cookie",
      payload: { cookie: "session=bad" },
    });
    expect(expired.statusCode).toBe(200);
    expect(JSON.parse(expired.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "auth_required", snapshot: null },
    });
    const afterExpired = await app.inject({ method: "GET", url: "/api/antdigital/quota" });
    expect(JSON.parse(afterExpired.body)).toMatchObject({
      status: "auth_required",
      snapshot: null,
    });

    const cleared = await app.inject({ method: "DELETE", url: "/api/antdigital/cookie" });
    expect(cleared.statusCode).toBe(200);
    expect(JSON.parse(cleared.body)).toEqual({ ok: true, cleared: true });
    expect(cookieSource.setCredential).toHaveBeenCalledWith(null);
    await expect(readFile(cookieFile, "utf8")).rejects.toThrow();
    const after = await app.inject({ method: "GET", url: "/api/antdigital/quota" });
    expect(JSON.parse(after.body)).toMatchObject({
      status: "not_configured",
      snapshot: null,
      error: { code: "ANTDIGITAL_NOT_CONFIGURED" },
    });
    await rm(cookieFile, { force: true });
  });

  it("serves Ant Digital MaaS Playwright login, screenshot and sync routes", async () => {
    const status: AntDigitalPlaywrightStatus = {
      loggedIn: false,
      loginState: "idle",
      loginActive: false,
      syncing: false,
      message: null,
      error: null,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: null,
      lastError: null,
      pollSeconds: 300,
      headless: true,
      updatedAt: "2027-01-01T00:00:00.000Z",
    };
    const waitingStatus: AntDigitalPlaywrightStatus = {
      ...status,
      loginState: "waiting_login",
      loginActive: true,
      hasScreenshot: true,
      screenshotVersion: 1,
      message: "请使用支付宝扫描二维码登录蚂蚁数科 MaaS。",
    };
    const syncEnvelope = {
      status: "not_configured" as const,
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt: "2027-01-01T00:00:00.000Z",
      error: { code: "ANTDIGITAL_NOT_CONFIGURED", message: "尚未登录。" },
    };
    const controller: AntDigitalPlaywrightController = {
      getStatus: vi.fn(() => status),
      startLogin: vi.fn(async () => waitingStatus),
      cancelLogin: vi.fn(async () => status),
      getScreenshot: vi.fn(() => ({ buffer: Buffer.from([1, 2, 3, 4]), version: 1 })),
      syncNow: vi.fn(async () => syncEnvelope),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
      clearCredentials: vi.fn(async () => undefined),
    };
    const { app } = createTestApp({ antdigitalPlaywright: controller });

    const statusResponse = await app.inject({
      method: "GET",
      url: "/api/antdigital/playwright/status",
    });
    expect(statusResponse.statusCode).toBe(200);
    expect(statusResponse.headers["cache-control"]).toBe("no-store");
    expect(JSON.parse(statusResponse.body)).toMatchObject({
      loggedIn: false,
      loginState: "idle",
    });

    const startResponse = await app.inject({
      method: "POST",
      url: "/api/antdigital/playwright/login/start",
      payload: { reset: true },
    });
    expect(startResponse.statusCode).toBe(200);
    expect(controller.startLogin).toHaveBeenCalledWith({ reset: true });
    expect(JSON.parse(startResponse.body)).toMatchObject({
      loginState: "waiting_login",
      loginActive: true,
      hasScreenshot: true,
    });

    const screenshotResponse = await app.inject({
      method: "GET",
      url: "/api/antdigital/playwright/login/screenshot",
    });
    expect(screenshotResponse.statusCode).toBe(200);
    expect(screenshotResponse.headers["content-type"]).toBe("image/png");
    expect(screenshotResponse.rawPayload).toEqual(Buffer.from([1, 2, 3, 4]));

    const cancelResponse = await app.inject({
      method: "POST",
      url: "/api/antdigital/playwright/login/cancel",
    });
    expect(cancelResponse.statusCode).toBe(200);
    expect(controller.cancelLogin).toHaveBeenCalled();

    const syncResponse = await app.inject({
      method: "POST",
      url: "/api/antdigital/playwright/sync",
    });
    expect(syncResponse.statusCode).toBe(200);
    expect(controller.syncNow).toHaveBeenCalled();
    expect(JSON.parse(syncResponse.body)).toMatchObject({ status: "not_configured" });
  });

  it("clears Ant Digital Playwright credentials before saving a new cookie and on credential clear", async () => {
    const { rm } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-antdigital.cookie";
    await rm(cookieFile, { force: true });
    let currentCookie: string | null = null;
    const cookieSource = {
      getCookie: vi.fn(async () => currentCookie),
      describe: () => "test-antdigital-cookie",
      setCredential: vi.fn((value: string | null) => {
        currentCookie = value;
      }),
    };
    const antdigitalService = new AntDigitalService({
      cookieSource,
      fetcher: { fetchQuota: vi.fn(async () => createAntDigitalRaw()) },
      cacheTtlMs: 60_000,
    });
    const snapshot = normalizeAntDigitalSnapshot(createAntDigitalRaw(), new Date());
    const controller: AntDigitalPlaywrightController = {
      getStatus: vi.fn(() => ({
        loggedIn: true,
        loginState: "authenticated",
        loginActive: false,
      })),
      startLogin: vi.fn(async () => ({
        loggedIn: true,
        loginState: "authenticated",
        loginActive: false,
      })),
      cancelLogin: vi.fn(async () => ({
        loggedIn: true,
        loginState: "authenticated",
        loginActive: false,
      })),
      getScreenshot: vi.fn(() => null),
      syncNow: vi.fn(async () => antdigitalService.acceptDirectSnapshot(snapshot)),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
      clearCredentials: vi.fn(async () => undefined),
    };
    const { app } = createTestApp({
      antdigitalService,
      antdigitalPlaywright: controller,
      antdigitalCookieSource: cookieSource,
    });

    const saved = await app.inject({
      method: "POST",
      url: "/api/antdigital/cookie",
      payload: { cookie: "session=renewed; alid=1" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "ok", snapshot: { provider: "antdigital" } },
    });
    expect(controller.clearCredentials).toHaveBeenCalledTimes(1);
    expect(controller.syncNow).toHaveBeenCalledTimes(1);

    const cleared = await app.inject({ method: "DELETE", url: "/api/antdigital/cookie" });
    expect(cleared.statusCode).toBe(200);
    expect(controller.clearCredentials).toHaveBeenCalledTimes(2);
    await rm(cookieFile, { force: true });
  });

  it("serves Qiniu quota envelopes and force-refreshes on POST", async () => {
    const qiniuService = createTestQiniu();
    const { app } = createTestApp({ qiniuService });

    const first = await app.inject({ method: "GET", url: "/api/qiniu/quota" });
    expect(first.statusCode).toBe(200);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(JSON.parse(first.body)).toMatchObject({
      status: "ok",
      cached: false,
      stale: false,
      snapshot: {
        provider: "qiniu",
        providerLabel: "七牛云",
        totalPacks: 2,
        activePacks: 2,
        inUsePacks: 1,
        primaryUnit: "GB",
        bucket: {
          key: "qiniu:respack:GB",
          category: "included_allowance",
          unit: "GB",
          limit: 150,
          used: 40,
          remaining: 110,
          source: "web_session",
          confidence: "exact",
        },
        packs: [
          { id: "qn-pack-1", status: "IN_USE", statusLabel: "使用中", remaining: 60 },
          { id: "qn-pack-2", status: "UNUSED", statusLabel: "未开始", remaining: 50 },
        ],
        monthOverview: [
          { id: "qn-month-1", itemName: "标准存储", monthUsed: 40, monthRemain: 110 },
        ],
      },
    });

    const second = await app.inject({ method: "GET", url: "/api/qiniu/quota" });
    expect(JSON.parse(second.body)).toMatchObject({ status: "ok", cached: true });

    const refresh = await app.inject({ method: "POST", url: "/api/qiniu/refresh" });
    expect(refresh.statusCode).toBe(200);
    expect(JSON.parse(refresh.body)).toMatchObject({ status: "ok", cached: false });
  });

  it("does not register Qiniu routes when no service is provided", async () => {
    const { app } = createTestApp();
    const quota = await app.inject({ method: "GET", url: "/api/qiniu/quota" });
    const cookie = await app.inject({
      method: "POST",
      url: "/api/qiniu/cookie",
      payload: { cookie: "session=ok" },
    });
    const status = await app.inject({ method: "GET", url: "/api/qiniu/playwright/status" });
    expect(quota.statusCode).toBe(404);
    expect(cookie.statusCode).toBe(404);
    expect(status.statusCode).toBe(404);
  });

  it("saves, validates, rejects and clears Qiniu cookies through the dashboard routes", async () => {
    const { rm, readFile } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-qiniu.cookie";
    await rm(cookieFile, { force: true });
    let currentCookie: string | null = "session=old";
    const cookieSource = {
      getCookie: vi.fn(async () => currentCookie),
      describe: () => "test-qiniu-cookie",
      setCredential: vi.fn((value: string | null) => {
        currentCookie = value;
      }),
    };
    const fetchQuota = vi.fn(async (cookie: string) => {
      if (cookie.includes("session=bad")) {
        throw new ProviderError("AUTH_REQUIRED", "七牛云登录态已失效或 Cookie 无效。", {
          httpStatus: 401,
          retryable: false,
        });
      }
      return createQiniuRaw();
    });
    const qiniuService = new QiniuService({
      cookieSource,
      fetcher: { fetchQuota },
      cacheTtlMs: 60_000,
    });
    const { app } = createTestApp({ qiniuService, qiniuCookieSource: cookieSource });

    const initial = await app.inject({ method: "GET", url: "/api/qiniu/quota" });
    expect(JSON.parse(initial.body).status).toBe("ok");

    const empty = await app.inject({
      method: "POST",
      url: "/api/qiniu/cookie",
      payload: { cookie: "   " },
    });
    expect(empty.statusCode).toBe(400);
    expect(JSON.parse(empty.body).error.code).toBe("QINIU_COOKIE_EMPTY");

    const setCookie = await app.inject({
      method: "POST",
      url: "/api/qiniu/cookie",
      payload: {
        cookie: "session=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=.qiniu.com; path=/; secure",
      },
    });
    expect(setCookie.statusCode).toBe(400);
    expect(JSON.parse(setCookie.body).error.code).toBe("QINIU_COOKIE_INVALID");

    const invalidShape = await app.inject({
      method: "POST",
      url: "/api/qiniu/cookie",
      payload: { cookie: "not-a-cookie-header" },
    });
    expect(invalidShape.statusCode).toBe(400);
    expect(JSON.parse(invalidShape.body).error.code).toBe("QINIU_COOKIE_INVALID");

    const saved = await app.inject({
      method: "POST",
      url: "/api/qiniu/cookie",
      payload: { cookie: "Cookie: session=new; qiniu_token=1" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "ok", snapshot: { provider: "qiniu" } },
    });
    expect(fetchQuota).toHaveBeenLastCalledWith("session=new; qiniu_token=1");
    expect(cookieSource.setCredential).toHaveBeenCalledWith("session=new; qiniu_token=1");
    expect(await readFile(cookieFile, "utf8")).toContain("session=new; qiniu_token=1");

    const expired = await app.inject({
      method: "POST",
      url: "/api/qiniu/cookie",
      payload: { cookie: "session=bad" },
    });
    expect(expired.statusCode).toBe(200);
    expect(JSON.parse(expired.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "auth_required", snapshot: null },
    });
    const afterExpired = await app.inject({ method: "GET", url: "/api/qiniu/quota" });
    expect(JSON.parse(afterExpired.body)).toMatchObject({
      status: "auth_required",
      snapshot: null,
    });

    const cleared = await app.inject({ method: "DELETE", url: "/api/qiniu/cookie" });
    expect(cleared.statusCode).toBe(200);
    expect(JSON.parse(cleared.body)).toEqual({ ok: true, cleared: true });
    expect(cookieSource.setCredential).toHaveBeenCalledWith(null);
    await expect(readFile(cookieFile, "utf8")).rejects.toThrow();
    const after = await app.inject({ method: "GET", url: "/api/qiniu/quota" });
    expect(JSON.parse(after.body)).toMatchObject({
      status: "not_configured",
      snapshot: null,
      error: { code: "QINIU_NOT_CONFIGURED" },
    });
    await rm(cookieFile, { force: true });
  });

  it("serves Qiniu Playwright login, screenshot and sync routes and clears saved cookie on reset", async () => {
    const { rm, access } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-qiniu.cookie";
    await rm(cookieFile, { force: true });
    await (await import("node:fs/promises")).writeFile(cookieFile, "session=stale", "utf8");
    let currentCookie: string | null = "session=stale";
    const cookieSource = {
      getCookie: vi.fn(async () => currentCookie),
      describe: () => "test-qiniu-cookie",
      setCredential: vi.fn((value: string | null) => {
        currentCookie = value;
      }),
    };
    const status = {
      loggedIn: false,
      loginState: "idle" as const,
      loginActive: false,
      syncing: false,
      message: null,
      error: null,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: null,
      lastError: null,
      pollSeconds: 300,
      headless: true,
      updatedAt: "2027-01-01T00:00:00.000Z",
    };
    const waitingStatus = {
      ...status,
      loginState: "waiting_login" as const,
      loginActive: true,
      hasScreenshot: true,
      screenshotVersion: 1,
      message: "请使用微信扫描二维码登录七牛云。",
    };
    const syncEnvelope = {
      status: "not_configured" as const,
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt: "2027-01-01T00:00:00.000Z",
      error: { code: "QINIU_NOT_CONFIGURED", message: "尚未登录。" },
    };
    const controller: QiniuPlaywrightController = {
      getStatus: vi.fn(() => status),
      startLogin: vi.fn(async () => waitingStatus),
      cancelLogin: vi.fn(async () => status),
      getScreenshot: vi.fn(() => ({ buffer: Buffer.from([1, 2, 3, 4]), version: 1 })),
      syncNow: vi.fn(async () => syncEnvelope),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
      clearCredentials: vi.fn(async () => undefined),
    };
    const qiniuService = new QiniuService({
      cookieSource,
      fetcher: { fetchQuota: vi.fn(async () => createQiniuRaw()) },
      cacheTtlMs: 60_000,
    });
    const { app } = createTestApp({
      qiniuService,
      qiniuPlaywright: controller,
      qiniuCookieSource: cookieSource,
    });

    const statusResponse = await app.inject({
      method: "GET",
      url: "/api/qiniu/playwright/status",
    });
    expect(statusResponse.statusCode).toBe(200);
    expect(statusResponse.headers["cache-control"]).toBe("no-store");
    expect(JSON.parse(statusResponse.body)).toMatchObject({
      loggedIn: false,
      loginState: "idle",
    });

    const startResponse = await app.inject({
      method: "POST",
      url: "/api/qiniu/playwright/login/start",
      payload: { reset: true },
    });
    expect(startResponse.statusCode).toBe(200);
    expect(cookieSource.setCredential).toHaveBeenCalledWith(null);
    await expect(access(cookieFile)).rejects.toThrow();
    expect(controller.startLogin).toHaveBeenCalledWith({ reset: true });
    expect(JSON.parse(startResponse.body)).toMatchObject({
      loginState: "waiting_login",
      loginActive: true,
      hasScreenshot: true,
    });

    const screenshotResponse = await app.inject({
      method: "GET",
      url: "/api/qiniu/playwright/login/screenshot",
    });
    expect(screenshotResponse.statusCode).toBe(200);
    expect(screenshotResponse.headers["content-type"]).toBe("image/png");
    expect(screenshotResponse.rawPayload).toEqual(Buffer.from([1, 2, 3, 4]));

    const cancelResponse = await app.inject({
      method: "POST",
      url: "/api/qiniu/playwright/login/cancel",
    });
    expect(cancelResponse.statusCode).toBe(200);
    expect(controller.cancelLogin).toHaveBeenCalled();

    const syncResponse = await app.inject({
      method: "POST",
      url: "/api/qiniu/playwright/sync",
    });
    expect(syncResponse.statusCode).toBe(200);
    expect(controller.syncNow).toHaveBeenCalled();
    expect(JSON.parse(syncResponse.body)).toMatchObject({ status: "not_configured" });
    await rm(cookieFile, { force: true });
  });

  it("clears Qiniu Playwright credentials before saving a new cookie and on credential clear", async () => {
    const { rm, writeFile } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-qiniu.cookie";
    await rm(cookieFile, { force: true });
    let currentCookie: string | null = null;
    const cookieSource = {
      getCookie: vi.fn(async () => currentCookie),
      describe: () => "test-qiniu-cookie",
      setCredential: vi.fn((value: string | null) => {
        currentCookie = value;
      }),
    };
    const qiniuService = new QiniuService({
      cookieSource,
      fetcher: { fetchQuota: vi.fn(async () => createQiniuRaw()) },
      cacheTtlMs: 60_000,
    });
    const snapshot = normalizeQiniuSnapshot(createQiniuRaw(), new Date());
    const controller: QiniuPlaywrightController = {
      getStatus: vi.fn(() => ({
        loggedIn: true,
        loginState: "authenticated",
        loginActive: false,
      })),
      startLogin: vi.fn(async () => ({
        loggedIn: true,
        loginState: "authenticated",
        loginActive: false,
      })),
      cancelLogin: vi.fn(async () => ({
        loggedIn: true,
        loginState: "authenticated",
        loginActive: false,
      })),
      getScreenshot: vi.fn(() => null),
      syncNow: vi.fn(async () => qiniuService.acceptDirectSnapshot(snapshot)),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
      clearCredentials: vi.fn(async () => undefined),
    };
    const { app } = createTestApp({
      qiniuService,
      qiniuPlaywright: controller,
      qiniuCookieSource: cookieSource,
    });

    const saved = await app.inject({
      method: "POST",
      url: "/api/qiniu/cookie",
      payload: { cookie: "session=renewed; qiniu_token=1" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "ok", snapshot: { provider: "qiniu" } },
    });
    expect(controller.clearCredentials).toHaveBeenCalledTimes(1);
    expect(controller.syncNow).toHaveBeenCalledTimes(1);

    const cleared = await app.inject({ method: "DELETE", url: "/api/qiniu/cookie" });
    expect(cleared.statusCode).toBe(200);
    expect(controller.clearCredentials).toHaveBeenCalledTimes(2);
    await rm(cookieFile, { force: true });
    void writeFile;
  });

  it("serves Trae quota envelopes from ingested snapshots", async () => {
    const traeService = new TraeService();
    const { app } = createTestApp({ traeService });

    const empty = await app.inject({ method: "GET", url: "/api/trae/quota" });
    expect(JSON.parse(empty.body)).toMatchObject({
      status: "not_configured",
      error: { code: "TRAE_NOT_CONFIGURED" },
    });

    const snapshot = normalizeTraeSnapshot({
      entitlement: {
        user_entitlement_pack_list: [
          {
            display_desc: "Pro 会员",
            entitlement_base_info: {
              ent_status: 1,
              quota: { credits_limit: 1000 },
            },
            usage: { credits_amount: 250 },
          },
        ],
      },
      usageWindow: { total_usage_amount: 12.5 },
      windowStartDate: "2026-12-02",
      windowEndDate: "2026-12-31",
    });
    traeService.acceptSnapshot(snapshot);

    const loaded = await app.inject({ method: "GET", url: "/api/trae/quota" });
    expect(loaded.statusCode).toBe(200);
    expect(JSON.parse(loaded.body)).toMatchObject({
      status: "ok",
      cached: true,
      snapshot: {
        provider: "trae",
        bucket: { limit: 1000, used: 250, remaining: 750 },
      },
    });
  });

  it("clears Trae browser credentials and cached snapshot", async () => {
    const traeService = new TraeService();
    const snapshot = normalizeTraeSnapshot({
      entitlement: {
        user_entitlement_pack_list: [
          {
            display_desc: "Pro 会员",
            entitlement_base_info: {
              ent_status: 1,
              quota: { credits_limit: 1000 },
            },
            usage: { credits_amount: 250 },
          },
        ],
      },
      usageWindow: { total_usage_amount: 12.5 },
      windowStartDate: "2026-12-02",
      windowEndDate: "2026-12-31",
    });
    traeService.acceptSnapshot(snapshot);
    const clearCredentials = vi.fn(async () => undefined);
    const traePlaywright = {
      getStatus: () => ({
        loggedIn: false,
        loginState: "idle" as const,
        loginActive: false,
        syncing: false,
        message: null,
        error: null,
        hasScreenshot: false,
        screenshotVersion: null,
        lastSyncAt: null,
        lastError: null,
        pollSeconds: 300,
        headless: true,
        updatedAt: TEST_NOW.toISOString(),
      }),
      startLogin: vi.fn(async () => traePlaywright.getStatus()),
      cancelLogin: vi.fn(async () => traePlaywright.getStatus()),
      getScreenshot: () => null,
      syncNow: vi.fn(async () => ({
        status: "not_configured" as const,
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt: TEST_NOW.toISOString(),
        error: { code: "TRAE_NOT_CONFIGURED", message: "尚未登录 Trae。" },
      })),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
      clearCredentials,
    } satisfies TraePlaywrightController;
    const { app } = createTestApp({ traeService, traePlaywright });

    const cleared = await app.inject({
      method: "DELETE",
      url: "/api/trae/credentials",
    });
    expect(cleared.statusCode).toBe(200);
    expect(JSON.parse(cleared.body)).toEqual({ ok: true, cleared: true });
    expect(clearCredentials).toHaveBeenCalledOnce();
    expect(traeService.peekSnapshot()).toBeNull();

    const after = await app.inject({ method: "GET", url: "/api/trae/quota" });
    expect(JSON.parse(after.body)).toMatchObject({
      status: "not_configured",
      snapshot: null,
      error: { code: "TRAE_NOT_CONFIGURED" },
    });
  });

  it("serves Qoder CN quota envelopes from ingested snapshots", async () => {
    const qoderService = new QoderService();
    const { app } = createTestApp({ qoderService });

    const empty = await app.inject({ method: "GET", url: "/api/qoder/quota" });
    expect(JSON.parse(empty.body)).toMatchObject({
      status: "not_configured",
      error: { code: "QODER_NOT_CONFIGURED" },
    });

    const snapshot = normalizeQoderSnapshot({
      usage: {
        total_quota: {
          quota_summary: {
            limit_value: 2000,
            used_value: 400,
            remaining_value: 1600,
            unit: "credits",
          },
        },
      },
      userPlan: { plan_tier: "pro" },
      userPlanError: null,
    });
    qoderService.acceptSnapshot(snapshot);

    const loaded = await app.inject({ method: "GET", url: "/api/qoder/quota" });
    expect(loaded.statusCode).toBe(200);
    expect(JSON.parse(loaded.body)).toMatchObject({
      status: "ok",
      cached: true,
      snapshot: {
        provider: "qoder",
        planName: "Pro",
        bucket: { limit: 2000, used: 400, remaining: 1600 },
      },
    });
  });

  it("exposes Qoder CN Playwright login, screenshot, cancel and sync routes", async () => {
    const statusPayload = {
      loggedIn: true,
      loginState: "authenticated",
      loginActive: false,
      syncing: false,
      message: null,
      error: null,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: "2026-12-31T04:00:00.000Z",
      lastError: null,
      pollSeconds: 300,
      headless: true,
      updatedAt: "2026-12-31T04:00:00.000Z",
    };
    const snapshot = normalizeQoderSnapshot({
      usage: { total_quota: { quota_summary: { limit_value: 100, used_value: 10 } } },
      userPlan: null,
      userPlanError: null,
    });
    const controller: QoderPlaywrightController = {
      getStatus: vi.fn(() => statusPayload),
      startLogin: vi.fn(async () => statusPayload),
      cancelLogin: vi.fn(async () => statusPayload),
      getScreenshot: vi.fn(() => ({ buffer: Buffer.from("png"), version: 7 })),
      syncNow: vi.fn(async () => ({
        status: "ok",
        snapshot,
        stale: false,
        cached: false,
        checkedAt: "2026-12-31T04:00:00.000Z",
        error: null,
      })),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
    };
    const { app } = createTestApp({ qoderPlaywright: controller });

    const status = await app.inject({ method: "GET", url: "/api/qoder/playwright/status" });
    expect(status.statusCode).toBe(200);
    expect(JSON.parse(status.body)).toMatchObject({ loggedIn: true });

    const login = await app.inject({
      method: "POST",
      url: "/api/qoder/playwright/login/start",
      payload: { reset: true },
    });
    expect(login.statusCode).toBe(200);
    expect(controller.startLogin).toHaveBeenCalledWith({ reset: true });

    const screenshot = await app.inject({
      method: "GET",
      url: "/api/qoder/playwright/login/screenshot",
    });
    expect(screenshot.statusCode).toBe(200);
    expect(screenshot.headers["content-type"]).toBe("image/png");
    expect(screenshot.body).toBe("png");

    const cancel = await app.inject({
      method: "POST",
      url: "/api/qoder/playwright/login/cancel",
    });
    expect(cancel.statusCode).toBe(200);
    expect(controller.cancelLogin).toHaveBeenCalledOnce();

    const sync = await app.inject({ method: "POST", url: "/api/qoder/playwright/sync" });
    expect(sync.statusCode).toBe(200);
    expect(JSON.parse(sync.body)).toMatchObject({
      status: "ok",
      snapshot: { provider: "qoder", bucket: { limit: 100, used: 10 } },
    });
    expect(controller.syncNow).toHaveBeenCalledOnce();
  });

  it("returns 404 for Qoder CN routes when no service is provided", async () => {
    const { app } = createTestApp();
    const quota = await app.inject({ method: "GET", url: "/api/qoder/quota" });
    const status = await app.inject({ method: "GET", url: "/api/qoder/playwright/status" });
    expect(quota.statusCode).toBe(404);
    expect(status.statusCode).toBe(404);
  });

  it("accepts pasted Qoder CN cookies, writes the file and triggers a sync", async () => {
    const { rm, readFile } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-qoder.cookie";
    await rm(cookieFile, { force: true });

    const snapshot = normalizeQoderSnapshot({
      usage: { total_quota: { quota_summary: { limit_value: 500, used_value: 50 } } },
      userPlan: { plan_tier: "pro" },
      userPlanError: null,
    });
    const controller: QoderPlaywrightController = {
      getStatus: vi.fn(),
      startLogin: vi.fn(async () => {
        throw new Error("unused");
      }),
      cancelLogin: vi.fn(async () => {
        throw new Error("unused");
      }),
      getScreenshot: vi.fn(() => null),
      syncNow: vi.fn(async () => ({
        status: "ok",
        snapshot,
        stale: false,
        cached: false,
        checkedAt: "2026-12-31T04:00:00.000Z",
        error: null,
      })),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
    };
    const { app } = createTestApp({
      qoderService: new QoderService(),
      qoderPlaywright: controller,
    });

    const invalid = await app.inject({
      method: "POST",
      url: "/api/qoder/cookie",
      payload: {
        cookie:
          "msToken=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=qoder.com.cn; path=/; secure",
      },
    });
    expect(invalid.statusCode).toBe(400);
    expect(JSON.parse(invalid.body).error.code).toBe("QODER_COOKIE_INVALID");

    const saved = await app.inject({
      method: "POST",
      url: "/api/qoder/cookie",
      payload: { cookie: "Cookie: acw_tc=abc; qoder_csrf_token=tok" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      ok: true,
      saved: true,
      pairs: 2,
      quota: { status: "ok", snapshot: { provider: "qoder", planName: "Pro" } },
    });
    expect(controller.syncNow).toHaveBeenCalledOnce();
    expect(await readFile(cookieFile, "utf8")).toContain("qoder_csrf_token=tok");

    const cleared = await app.inject({ method: "DELETE", url: "/api/qoder/cookie" });
    expect(cleared.statusCode).toBe(200);
    expect(JSON.parse(cleared.body)).toEqual({ ok: true, cleared: true });
    await rm(cookieFile, { force: true });
  });

  it("serves Loomy quota envelopes from ingested snapshots", async () => {
    const loomyService = new LoomyService();
    const { app } = createTestApp({ loomyService });

    const empty = await app.inject({ method: "GET", url: "/api/loomy/quota" });
    expect(JSON.parse(empty.body)).toMatchObject({
      status: "not_configured",
      error: { code: "LOOMY_NOT_CONFIGURED" },
    });

    const snapshot = normalizeLoomySnapshot({
      me: { userId: "u1", maskedPhone: "182****5089" },
      summary: { permanent: 5000, daily: 2000 },
      usage: { today: "2027-01-01", days: [{ date: "2027-01-01", points: 120 }] },
    });
    loomyService.acceptSnapshot(snapshot);

    const loaded = await app.inject({ method: "GET", url: "/api/loomy/quota" });
    expect(loaded.statusCode).toBe(200);
    expect(JSON.parse(loaded.body)).toMatchObject({
      status: "ok",
      cached: true,
      snapshot: {
        provider: "loomy",
        bucket: { remaining: 7000, source: "playwright" },
        permanentPoints: 5000,
        dailyPoints: 2000,
      },
    });
  });

  it("exposes Loomy Playwright login, screenshot, cancel and sync routes", async () => {
    const statusPayload = {
      loggedIn: true,
      loginState: "authenticated",
      loginActive: false,
      syncing: false,
      message: null,
      error: null,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: "2027-01-01T07:00:00.000Z",
      lastError: null,
      pollSeconds: 300,
      headless: true,
      updatedAt: "2027-01-01T07:00:00.000Z",
    };
    const snapshot = normalizeLoomySnapshot({
      me: { userId: "u1" },
      summary: { permanent: 5000, daily: 2000 },
      usage: { today: "2027-01-01", days: [{ date: "2027-01-01", points: 0 }] },
    });
    const controller: LoomyPlaywrightController = {
      getStatus: vi.fn(() => statusPayload),
      startLogin: vi.fn(async () => statusPayload),
      cancelLogin: vi.fn(async () => statusPayload),
      getScreenshot: vi.fn(() => ({ buffer: Buffer.from("png"), version: 3 })),
      syncNow: vi.fn(async () => ({
        status: "ok",
        snapshot,
        stale: false,
        cached: false,
        checkedAt: "2027-01-01T07:00:00.000Z",
        error: null,
      })),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
    };
    const { app } = createTestApp({ loomyPlaywright: controller });

    const status = await app.inject({ method: "GET", url: "/api/loomy/playwright/status" });
    expect(status.statusCode).toBe(200);
    expect(JSON.parse(status.body)).toMatchObject({ loggedIn: true });

    const login = await app.inject({
      method: "POST",
      url: "/api/loomy/playwright/login/start",
      payload: { reset: true },
    });
    expect(login.statusCode).toBe(200);
    expect(controller.startLogin).toHaveBeenCalledWith({ reset: true });

    const screenshot = await app.inject({
      method: "GET",
      url: "/api/loomy/playwright/login/screenshot",
    });
    expect(screenshot.statusCode).toBe(200);
    expect(screenshot.headers["content-type"]).toBe("image/png");
    expect(screenshot.body).toBe("png");

    const cancel = await app.inject({
      method: "POST",
      url: "/api/loomy/playwright/login/cancel",
    });
    expect(cancel.statusCode).toBe(200);
    expect(controller.cancelLogin).toHaveBeenCalledOnce();

    const sync = await app.inject({ method: "POST", url: "/api/loomy/playwright/sync" });
    expect(sync.statusCode).toBe(200);
    expect(JSON.parse(sync.body)).toMatchObject({
      status: "ok",
      snapshot: { provider: "loomy", bucket: { remaining: 7000 } },
    });
    expect(controller.syncNow).toHaveBeenCalledOnce();
  });

  it("returns 404 for Loomy routes when no service is provided", async () => {
    const { app } = createTestApp();
    const quota = await app.inject({ method: "GET", url: "/api/loomy/quota" });
    const status = await app.inject({ method: "GET", url: "/api/loomy/playwright/status" });
    expect(quota.statusCode).toBe(404);
    expect(status.statusCode).toBe(404);
  });

  it("accepts pasted Loomy cookies, writes the file and triggers a sync", async () => {
    const { rm, readFile } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-loomy.cookie";
    await rm(cookieFile, { force: true });

    const snapshot = normalizeLoomySnapshot({
      me: { userId: "u1" },
      summary: { permanent: 5000, daily: 2000 },
      usage: { today: "2027-01-01", days: [{ date: "2027-01-01", points: 0 }] },
    });
    const controller: LoomyPlaywrightController = {
      getStatus: vi.fn(),
      startLogin: vi.fn(async () => {
        throw new Error("unused");
      }),
      cancelLogin: vi.fn(async () => {
        throw new Error("unused");
      }),
      getScreenshot: vi.fn(() => null),
      syncNow: vi.fn(async () => ({
        status: "ok",
        snapshot,
        stale: false,
        cached: false,
        checkedAt: "2027-01-01T07:00:00.000Z",
        error: null,
      })),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
    };
    const { app } = createTestApp({
      loomyService: new LoomyService(),
      loomyPlaywright: controller,
    });

    const invalid = await app.inject({
      method: "POST",
      url: "/api/loomy/cookie",
      payload: {
        cookie: "acw_tc=abc; expires=Wed, 07 Jan 2027 19:09:35 GMT; domain=loomy.xunfei.cn; path=/; secure",
      },
    });
    expect(invalid.statusCode).toBe(400);
    expect(JSON.parse(invalid.body).error.code).toBe("LOOMY_COOKIE_INVALID");

    const saved = await app.inject({
      method: "POST",
      url: "/api/loomy/cookie",
      payload: { cookie: "Cookie: acw_tc=abc; loomy_web_session=tok" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "ok", snapshot: { provider: "loomy", bucket: { remaining: 7000 } } },
    });
    expect(controller.syncNow).toHaveBeenCalledOnce();
    expect(await readFile(cookieFile, "utf8")).toContain("loomy_web_session=tok");

    const cleared = await app.inject({ method: "DELETE", url: "/api/loomy/cookie" });
    expect(cleared.statusCode).toBe(200);
    expect(JSON.parse(cleared.body)).toEqual({ ok: true, cleared: true });
    await rm(cookieFile, { force: true });
  });

  it("validates pasted Doubao Work cookies before saving", async () => {
    const { rm, readFile } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-doubao-work.cookie";
    await rm(cookieFile, { force: true });

    const doubaoWorkService = new DoubaoWorkService();
    const { app } = createTestApp({ doubaoWorkService });

    const missingSession = await app.inject({
      method: "POST",
      url: "/api/doubao-work/cookie",
      payload: { cookie: "ttwid=w1; passport_csrf_token=t" },
    });
    expect(missingSession.statusCode).toBe(400);
    expect(JSON.parse(missingSession.body).error.code).toBe("DOUBAO_WORK_COOKIE_INVALID");

    const saved = await app.inject({
      method: "POST",
      url: "/api/doubao-work/cookie",
      payload: { cookie: "sessionid=abc; sid_tt=tt; ttwid=w1" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({ ok: true, saved: true, pairs: 3 });
    expect(await readFile(cookieFile, "utf8")).toContain("sessionid=abc");

    const cleared = await app.inject({ method: "DELETE", url: "/api/doubao-work/cookie" });
    expect(cleared.statusCode).toBe(200);
    await rm(cookieFile, { force: true });
  });

  it("serves Doubao Work quota envelopes from ingested snapshots", async () => {
    const doubaoWorkService = new DoubaoWorkService();
    const { app } = createTestApp({ doubaoWorkService });

    const empty = await app.inject({ method: "GET", url: "/api/doubao-work/quota" });
    expect(JSON.parse(empty.body)).toMatchObject({
      status: "not_configured",
      error: { code: "DOUBAO_WORK_NOT_CONFIGURED" },
    });

    const snapshot = normalizeDoubaoWorkSnapshot({
      overview: {
        code: 0,
        data: {
          current_subscription: {
            display: { short_name: "标准套餐" },
            end_time: 1_800_000_000_000,
            is_gift: false,
          },
          quota_balance_overview: { total_remaining_amount: "800" },
          package_entitlement_groups: [
            {
              entitlements: [
                {
                  display: { title: "标准套餐" },
                  total_amount: "1000",
                  used_amount: "200",
                },
              ],
            },
          ],
        },
      },
    });
    doubaoWorkService.acceptSnapshot(snapshot);

    const loaded = await app.inject({ method: "GET", url: "/api/doubao-work/quota" });
    expect(loaded.statusCode).toBe(200);
    expect(JSON.parse(loaded.body)).toMatchObject({
      status: "ok",
      cached: true,
      snapshot: {
        provider: "doubao-work",
        planName: "标准套餐",
        bucket: { limit: 1000, used: 200, remaining: 800 },
      },
    });
  });

  it("exposes Doubao Work Playwright login, screenshot, cancel and sync routes", async () => {
    const doubaoWorkService = new DoubaoWorkService();
    const snapshot = normalizeDoubaoWorkSnapshot({
      overview: {
        code: 0,
        data: {
          current_subscription: {
            display: { short_name: "免费体验" },
            end_time: 1_800_000_000_000,
            is_gift: true,
          },
          quota_balance_overview: { total_remaining_amount: "983" },
        },
      },
    });
    let status: PlaywrightStatus = {
      loggedIn: false,
      loginState: "idle",
      loginActive: false,
      syncing: false,
      message: null,
      error: null,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: null,
      lastError: null,
      pollSeconds: 300,
      headless: true,
      updatedAt: TEST_NOW.toISOString(),
    };
    const screenshot = { buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]), version: 3 };
    const controller = {
      getStatus: vi.fn(() => status),
      startLogin: vi.fn(async () => {
        status = {
          ...status,
          loginState: "waiting_login",
          loginActive: true,
          hasScreenshot: true,
          screenshotVersion: 3,
        };
        return status;
      }),
      cancelLogin: vi.fn(async () => {
        status = { ...status, loginState: "idle", loginActive: false };
        return status;
      }),
      getScreenshot: vi.fn((): { buffer: Buffer; version: number } | null => screenshot),
      syncNow: vi.fn(async () => doubaoWorkService.acceptSnapshot(snapshot)),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
    } satisfies DoubaoWorkPlaywrightController;
    const { app } = createTestApp({
      doubaoWorkService,
      doubaoWorkPlaywright: controller,
    });

    const loadedStatus = await app.inject({
      method: "GET",
      url: "/api/doubao-work/playwright/status",
    });
    expect(loadedStatus.statusCode).toBe(200);
    expect(JSON.parse(loadedStatus.body)).toMatchObject({ loginState: "idle" });

    const started = await app.inject({
      method: "POST",
      url: "/api/doubao-work/playwright/login/start",
      payload: { reset: true },
    });
    expect(started.statusCode).toBe(200);
    expect(controller.startLogin).toHaveBeenCalledWith({ reset: true });
    expect(JSON.parse(started.body)).toMatchObject({
      loginState: "waiting_login",
      hasScreenshot: true,
      screenshotVersion: 3,
    });

    const image = await app.inject({
      method: "GET",
      url: "/api/doubao-work/playwright/login/screenshot",
    });
    expect(image.statusCode).toBe(200);
    expect(image.headers["content-type"]).toBe("image/png");

    const cancelled = await app.inject({
      method: "POST",
      url: "/api/doubao-work/playwright/login/cancel",
    });
    expect(cancelled.statusCode).toBe(200);
    expect(controller.cancelLogin).toHaveBeenCalledTimes(1);

    const synced = await app.inject({
      method: "POST",
      url: "/api/doubao-work/playwright/sync",
    });
    expect(synced.statusCode).toBe(200);
    expect(JSON.parse(synced.body)).toMatchObject({
      status: "ok",
      snapshot: { provider: "doubao-work", bucket: { remaining: 983 } },
    });
  });

  it("does not register Doubao Work routes when no service is provided", async () => {
    const { app } = createTestApp();
    const quota = await app.inject({ method: "GET", url: "/api/doubao-work/quota" });
    expect(quota.statusCode).toBe(404);
    const status = await app.inject({
      method: "GET",
      url: "/api/doubao-work/playwright/status",
    });
    expect(status.statusCode).toBe(404);
  });

  it("serves the health check", async () => {
    const { app } = createTestApp();
    const response = await app.inject({ method: "GET", url: "/healthz" });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      status: "ok",
      service: "quota-radar",
    });
  });

  it("saves and clears WorkBuddy cookies through the dashboard routes", async () => {
    const { rm, readFile } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test.cookie";
    await rm(cookieFile, { force: true });
    const clearCredentials = vi.fn(async () => undefined);
    const base = createFakePlaywright();
    const playwright: PlaywrightController = {
      ...base.controller,
      clearCredentials,
    };
    const { app, fetcher } = createTestApp({ playwright });

    const initial = await app.inject({ method: "GET", url: "/api/quota" });
    expect(JSON.parse(initial.body).status).toBe("ok");

    const invalid = await app.inject({
      method: "POST",
      url: "/api/workbuddy/cookie",
      payload: { cookie: "foo=bar" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(JSON.parse(invalid.body).error.code).toBe("WORKBUDDY_COOKIE_INVALID");

    const saved = await app.inject({
      method: "POST",
      url: "/api/workbuddy/cookie",
      payload: { cookie: "Cookie: session=abc123; foo=bar" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      ok: true,
      saved: true,
      pairs: 2,
      quota: { status: "ok" },
    });
    expect(await readFile(cookieFile, "utf8")).toContain("session=abc123");
    expect(clearCredentials).toHaveBeenCalledOnce();
    expect(fetcher.fetchQuota).toHaveBeenCalledWith("session=abc123; foo=bar");

    const cleared = await app.inject({ method: "DELETE", url: "/api/workbuddy/cookie" });
    expect(cleared.statusCode).toBe(200);
    expect(JSON.parse(cleared.body)).toEqual({ ok: true, cleared: true });
    await expect(readFile(cookieFile, "utf8")).rejects.toThrow();
    const after = await app.inject({ method: "GET", url: "/api/quota" });
    expect(JSON.parse(after.body).status).toBe("not_configured");
    await rm(cookieFile, { force: true });
  });

  it("saves, validates and clears DeepSeek API keys through the dashboard routes", async () => {
    const { rm, readFile } = await import("node:fs/promises");
    const keyFile = "/tmp/quota-radar-test.deepseek";
    await rm(keyFile, { force: true });
    let currentKey: string | null = "sk-old";
    const keySource = {
      getApiKey: vi.fn(async () => currentKey),
      describe: () => "test-deepseek-key",
      setApiKey: vi.fn((value: string | null) => {
        currentKey = value;
      }),
    };
    const fetchBalance = vi.fn(async (key: string) => {
      if (key === "sk-bad") {
        throw new ProviderError("AUTH_REQUIRED", "DeepSeek API Key 无效或无权限。", {
          httpStatus: 401,
        });
      }
      return {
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
    });
    const deepseek = new DeepSeekService({
      apiKeySource: keySource,
      fetcher: { fetchBalance },
      cacheTtlMs: 60_000,
    });
    const { app } = createTestApp({ deepseek, deepseekKeySource: keySource });

    const empty = await app.inject({
      method: "POST",
      url: "/api/deepseek/key",
      payload: { apiKey: "   " },
    });
    expect(empty.statusCode).toBe(400);
    expect(JSON.parse(empty.body).error.code).toBe("DEEPSEEK_KEY_EMPTY");

    const saved = await app.inject({
      method: "POST",
      url: "/api/deepseek/key",
      payload: { apiKey: "Authorization: Bearer sk-new" },
    });
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "ok", snapshot: { provider: "deepseek" } },
    });
    expect(fetchBalance).toHaveBeenCalledWith("sk-new");
    expect(await readFile(keyFile, "utf8")).toContain("sk-new");
    expect(keySource.setApiKey).toHaveBeenCalledWith("sk-new");

    const invalid = await app.inject({
      method: "POST",
      url: "/api/deepseek/key",
      payload: { apiKey: "sk-bad" },
    });
    expect(invalid.statusCode).toBe(200);
    expect(JSON.parse(invalid.body)).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "auth_required", snapshot: null },
    });

    const cleared = await app.inject({ method: "DELETE", url: "/api/deepseek/key" });
    expect(cleared.statusCode).toBe(200);
    expect(JSON.parse(cleared.body)).toEqual({ ok: true, cleared: true });
    expect(keySource.setApiKey).toHaveBeenCalledWith(null);
    await expect(readFile(keyFile, "utf8")).rejects.toThrow();
    const after = await app.inject({ method: "GET", url: "/api/deepseek/quota" });
    expect(JSON.parse(after.body).status).toBe("not_configured");
    await rm(keyFile, { force: true });
  });

  it("clears Qoder CN, Loomy and Doubao Work credentials and cached snapshots", async () => {
    const { rm } = await import("node:fs/promises");
    const makeController = () => ({
      getStatus: vi.fn(),
      startLogin: vi.fn(async () => {
        throw new Error("unused");
      }),
      cancelLogin: vi.fn(async () => {
        throw new Error("unused");
      }),
      getScreenshot: vi.fn(() => null),
      syncNow: vi.fn(),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
      clearCredentials: vi.fn(async () => undefined),
    });
    const qoderService = new QoderService();
    const qoderController = makeController();
    qoderService.acceptSnapshot(
      normalizeQoderSnapshot({
        usage: { total_quota: { quota_summary: { limit_value: 500, used_value: 50 } } },
        userPlan: { plan_tier: "pro" },
        userPlanError: null,
      }),
    );
    const loomyService = new LoomyService();
    const loomyController = makeController();
    loomyService.acceptSnapshot(
      normalizeLoomySnapshot({
        me: { userId: "1", phone: "182****5089" },
        summary: {
          permanent: 10,
          daily: 5,
          dailyCheckIn: { status: "claimed", amount: 5, businessDate: "2027-01-01", resetsAt: null },
        },
        usage: {
          timezone: "Asia/Shanghai",
          today: "2027-01-01",
          days: [{ date: "2027-01-01", points: 0 }],
          total: 0,
          current: 0,
          yesterday: 0,
          average: 0,
          todayShare: 0,
          changePercent: 0,
        },
      }),
    );
    const doubaoService = new DoubaoWorkService();
    const doubaoController = makeController();
    doubaoService.acceptSnapshot(
      normalizeDoubaoWorkSnapshot({
        overview: {
          code: 0,
          data: {
            current_subscription: {
              display: { short_name: "标准套餐" },
              end_time: 1_800_000_000_000,
              is_gift: false,
            },
            quota_balance_overview: { total_remaining_amount: "800" },
            package_entitlement_groups: [
              {
                entitlements: [
                  {
                    display: { title: "标准套餐" },
                    total_amount: "1000",
                    used_amount: "200",
                  },
                ],
              },
            ],
          },
        },
      }),
    );
    const qoderCookieSource = { getCookie: vi.fn(async () => null), describe: () => "test", setCredential: vi.fn() };
    const loomyCookieSource = { getCookie: vi.fn(async () => null), describe: () => "test", setCredential: vi.fn() };
    const doubaoWorkCookieSource = { getCookie: vi.fn(async () => null), describe: () => "test", setCredential: vi.fn() };
    const { app } = createTestApp({
      qoderService,
      qoderPlaywright: qoderController,
      loomyService,
      loomyPlaywright: loomyController,
      doubaoWorkService: doubaoService,
      doubaoWorkPlaywright: doubaoController,
      qoderCookieSource,
      loomyCookieSource,
      doubaoWorkCookieSource,
    });

    for (const [kind, service, controller, source] of [
      ["qoder", qoderService, qoderController, qoderCookieSource],
      ["loomy", loomyService, loomyController, loomyCookieSource],
      ["doubao", doubaoService, doubaoController, doubaoWorkCookieSource],
    ] as const) {
      const url = kind === "doubao" ? "/api/doubao-work" : `/api/${kind}`;
      expect(service.peekSnapshot()).not.toBeNull();
      const cleared = await app.inject({
        method: "DELETE",
        url: kind === "qoder" ? `/api/qoder/cookie` : `${url}/cookie`,
      });
      expect(cleared.statusCode).toBe(200);
      expect(JSON.parse(cleared.body)).toEqual({ ok: true, cleared: true });
      expect(controller.clearCredentials).toHaveBeenCalledOnce();
      expect(source.setCredential).toHaveBeenCalledWith(null);
      expect(service.peekSnapshot()).toBeNull();
      const after = await app.inject({ method: "GET", url: `${url}/quota` });
      expect(JSON.parse(after.body).status).toBe("not_configured");
    }
    await rm("/tmp/quota-radar-test-qoder.cookie", { force: true });
    await rm("/tmp/quota-radar-test-loomy.cookie", { force: true });
    await rm("/tmp/quota-radar-test-doubao-work.cookie", { force: true });
  });

  it("validates and persists Ark cookies and returns to setup when Playwright credentials reset", async () => {
    const { rm, readFile, access, writeFile } = await import("node:fs/promises");
    const cookieFile = "/tmp/quota-radar-test-ark.cookie";
    await rm(cookieFile, { force: true });
    const raw = {
      items: [
        {
          FoundationModelName: "doubao-seed-2.0",
          DisplayName: "豆包 Seed 2.0",
          VendorName: "字节跳动",
          State: "Available",
          InferenceFreeUsage: { Total: 1000, Consumed: 400 },
        },
      ],
      totalCount: 1,
    };
    const syncEnvelope = {
      status: "ok" as const,
      snapshot: { provider: "ark" as const },
      stale: false,
      cached: false,
      checkedAt: "2027-01-01T07:00:00.000Z",
    };
    const cookieSource = {
      getCookie: vi.fn(async () => "csrfToken=csrf-123; sessionid=ok"),
      describe: () => "test-ark-cookie",
      setCredential: vi.fn(),
    };
    const service = new ArkService({
      cookieSource: {
        getCookie: async () => "csrfToken=csrf-123; sessionid=ok",
        describe: () => "test-ark-cookie",
      },
      fetcher: { fetchQuota: vi.fn(async () => raw) },
      cacheTtlMs: 60_000,
      now: () => new Date("2027-01-01T07:00:00.000Z"),
    });
    const controller = {
      getStatus: vi.fn(() => ({
        loggedIn: false,
        loginState: "idle" as const,
        loginActive: false,
        syncing: false,
        headless: true,
        pollSeconds: 0,
        hasScreenshot: false,
        screenshotVersion: null,
        message: null,
        error: null,
        lastError: null,
        lastSyncAt: null,
      })),
      startLogin: vi.fn(async () => controller.getStatus()),
      cancelLogin: vi.fn(async () => controller.getStatus()),
      getScreenshot: vi.fn(() => null),
      syncNow: vi.fn(async () => syncEnvelope),
      startAutoSync: vi.fn(),
      close: vi.fn(async () => undefined),
      clearCredentials: vi.fn(async () => undefined),
    };
    const { app } = createTestApp({
      arkService: service,
      arkPlaywright: controller,
      arkCookieSource: cookieSource,
    });

    const missingCsrf = await app.inject({
      method: "POST",
      url: "/api/ark/cookie",
      payload: { cookie: "sessionid=only-session" },
    });
    expect(missingCsrf.statusCode).toBe(400);
    expect(missingCsrf.json().error.code).toBe("ARK_COOKIE_INVALID");
    expect(missingCsrf.json().error.message).toContain("csrfToken");
    expect(controller.syncNow).not.toHaveBeenCalled();

    const saved = await app.inject({
      method: "POST",
      url: "/api/ark/cookie",
      payload: { cookie: "Cookie: csrfToken=csrf-123; sessionid=ok\n" },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({
      ok: true,
      saved: true,
      quota: { status: "ok", snapshot: { provider: "ark" } },
    });
    expect(cookieSource.setCredential).toHaveBeenCalledWith(
      "csrfToken=csrf-123; sessionid=ok",
    );
    expect(controller.clearCredentials).toHaveBeenCalledTimes(1);
    expect(controller.syncNow).toHaveBeenCalledTimes(1);
    expect((await readFile(cookieFile, "utf8")).trim()).toBe(
      "csrfToken=csrf-123; sessionid=ok",
    );

    const cleared = await app.inject({ method: "DELETE", url: "/api/ark/cookie" });
    expect(cleared.statusCode).toBe(200);
    expect(cookieSource.setCredential).toHaveBeenLastCalledWith(null);
    expect(controller.clearCredentials).toHaveBeenCalledTimes(2);
    await expect(access(cookieFile)).rejects.toThrow();

    await writeFile(cookieFile, "csrfToken=old; sessionid=old", "utf8");
    const started = await app.inject({
      method: "POST",
      url: "/api/ark/playwright/login/start",
      payload: { reset: true },
    });
    expect(started.statusCode).toBe(200);
    expect(controller.startLogin).toHaveBeenCalledWith({ reset: true });
    await expect(access(cookieFile)).rejects.toThrow();
    await rm(cookieFile, { force: true });
  });

});
