import { access, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AntDigitalCookieSource } from "../src/providers/antdigital/cookie.js";
import type { QiniuCookieSource } from "../src/providers/qiniu/cookie.js";
import type { ArkCookieSource } from "../src/providers/ark/cookie.js";
import { AntDigitalPlaywrightCollector } from "../src/services/antdigital-playwright-collector.js";
import { PlaywrightWorkBuddyCollector } from "../src/services/playwright-collector.js";
import { writePlaywrightCookieJar } from "../src/services/playwright-cookie-jar.js";
import { AntDigitalService } from "../src/services/antdigital-service.js";
import { QiniuPlaywrightCollector } from "../src/services/qiniu-playwright-collector.js";
import { QiniuService } from "../src/services/qiniu-service.js";
import { ArkPlaywrightCollector } from "../src/services/ark-playwright-collector.js";
import { ArkService } from "../src/services/ark-service.js";
import { QuotaService } from "../src/services/quota-service.js";
import { TraePlaywrightCollector } from "../src/services/trae-playwright-collector.js";
import { TraeService } from "../src/services/trae-service.js";
import {
  createFreeAccounts,
  createPaidAccounts,
  createSummaryData,
} from "./fixtures/workbuddy.js";

const NOW = new Date("2027-01-01T07:00:00.000Z");
const TEMP_ROOT = path.join(
  os.tmpdir(),
  `quota-radar-session-persistence-${process.pid}`,
);

const browserMock = vi.hoisted(() => {
  const persistent = new Map<string, Array<Record<string, unknown>>>();
  const launched: Array<{ dir: string; login: boolean }> = [];

  class FakeContext {
    private readonly dir: string;
    private readonly login: boolean;
    private readonly pagesList: Array<ReturnType<typeof createPage>>;
    private readonly cookieStore: Array<Record<string, unknown>>;
    private currentUrl = "about:blank";

    constructor(dir: string, options: { viewport?: { width?: number } }) {
      this.dir = dir;
      this.login = options.viewport?.width === 1280;
      this.cookieStore = [...(persistent.get(dir) ?? [])];
      const page = this.createPage();
      this.pagesList = [page];
    }

    private createPage() {
      return {
        setDefaultTimeout: () => undefined,
        route: async () => undefined,
        goto: async (url: string) => {
          this.currentUrl = url;
          if (this.login) {
            if (url.includes("console.volcengine.com")) {
              this.cookieStore.push(
                {
                  name: "csrfToken",
                  value: "csrf-123",
                  domain: ".volcengine.com",
                  path: "/",
                  expires: -1,
                  httpOnly: false,
                  secure: true,
                  sameSite: "Lax",
                },
                {
                  name: "sessionid",
                  value: "ark-session",
                  domain: ".volcengine.com",
                  path: "/",
                  expires: -1,
                  httpOnly: true,
                  secure: true,
                  sameSite: "Lax",
                },
              );
            } else {
              this.cookieStore.push(
                url.includes("qiniu.com")
                  ? {
                      name: "qiniu_session",
                      value: "qiniu-session",
                      domain: ".qiniu.com",
                      path: "/",
                      expires: -1,
                      httpOnly: true,
                      secure: true,
                      sameSite: "Lax",
                    }
                  : {
                      name: "ant_session",
                      value: "ant-session",
                      domain: ".antdigital.com",
                      path: "/",
                      expires: -1,
                      httpOnly: true,
                      secure: true,
                      sameSite: "Lax",
                    },
              );
            }
          }
        },
        waitForTimeout: async () => undefined,
        title: async () => "Trae",
        reload: async () => undefined,
        waitForSelector: async () => undefined,
        screenshot: async () => Buffer.from("png"),
        locator: () => ({
          first: () => ({
            count: async () => 0,
            isVisible: async () => false,
            screenshot: async () => Buffer.from("png"),
          }),
          last: () => ({
            count: async () => 0,
            isVisible: async () => false,
            screenshot: async () => Buffer.from("png"),
          }),
        }),
        on: (event: string, handler: (value: unknown) => void) => {
          if (event === "request") {
            handler({
              url: () => "https://api.trae.cn/trae/api/v2/pay/user_current_entitlement_list",
              headers: () => ({ authorization: "Cloud-IDE-JWT test-jwt" }),
            });
          }
        },
        evaluate: async (expression: string) => {
          const hasCookie = (name: string) =>
            this.cookieStore.some(
              (cookie) => cookie.name === name && cookie.value !== "",
            );
          if (expression.includes("get-user-resource-summary")) {
            if (!hasCookie("wb_session")) {
              return {
                ok: false,
                code: "AUTH_REQUIRED",
                message: "WorkBuddy 登录态无效。",
              };
            }
            return {
              ok: true,
              payload: {
                summary: { code: 0, data: createSummaryData() },
                freePackages: { code: 0, data: { Accounts: createFreeAccounts() } },
                paidPackages: { code: 0, data: { Accounts: createPaidAccounts() } },
              },
            };
          }
          if (expression.includes("CheckLogin")) {
            return hasCookie("trae_session")
              ? { ok: true }
              : { ok: false, code: "AUTH_REQUIRED", message: "Trae 尚未登录。" };
          }
          if (expression.includes("user_current_entitlement_list")) {
            if (!hasCookie("trae_session")) {
              return {
                ok: false,
                code: "AUTH_REQUIRED",
                message: "Trae 登录态已失效。",
              };
            }
            return {
              ok: true,
              payload: {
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
                usageWindowError: null,
                windowStartDate: "2026-12-02",
                windowEndDate: "2026-12-31",
              },
            };
          }
          return { ok: false, code: "UPSTREAM_ERROR", message: "unexpected expression" };
        },
        url: () => this.currentUrl,
      };
    }

    pages() {
      return this.pagesList;
    }

    async cookies(rawUrl?: string) {
      if (!rawUrl) {
        return [...this.cookieStore];
      }
      const host = new URL(rawUrl).hostname;
      return this.cookieStore.filter((cookie) => {
        const domain = String(cookie.domain).replace(/^\./, "");
        return host === domain || host.endsWith(`.${domain}`);
      });
    }

    async addCookies(cookies: Array<Record<string, unknown>>) {
      for (const cookie of cookies) {
        const index = this.cookieStore.findIndex(
          (item) =>
            item.name === cookie.name &&
            item.domain === cookie.domain &&
            item.path === cookie.path,
        );
        if (index >= 0) {
          this.cookieStore[index] = cookie;
        } else {
          this.cookieStore.push(cookie);
        }
      }
    }

    async close() {
      // Real Chromium only keeps persistent cookies in a profile; session
      // cookies (expires = -1) disappear when the context is reopened.
      persistent.set(
        this.dir,
        this.cookieStore.filter((cookie) => Number(cookie.expires) > 0),
      );
    }
  }

  return {
    persistent,
    launched,
    launch: async (
      dir: string,
      options: { viewport?: { width?: number } },
    ) => {
      launched.push({ dir, login: options.viewport?.width === 1280 });
      return new FakeContext(dir, options);
    },
  };
});

vi.mock("playwright-core", () => ({
  chromium: { launchPersistentContext: browserMock.launch },
}));

beforeEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  await mkdir(TEMP_ROOT, { recursive: true });
  browserMock.persistent.clear();
  browserMock.launched.length = 0;
});

afterEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
});

function qiniuPayload() {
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
          expiration_end: 1790000000,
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

function antPayload() {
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

function arkPayload() {
  return {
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
}

function arkCookieSource(): ArkCookieSource {
  return {
    getCookie: async () => null,
    describe: () => "empty-ark-cookie",
    setCredential: () => undefined,
  };
}

function qiniuCookieSource(): QiniuCookieSource {
  return {
    getCookie: async () => null,
    describe: () => "empty-qiniu-cookie",
    setCredential: () => undefined,
  };
}

function antCookieSource(): AntDigitalCookieSource {
  return {
    getCookie: async () => null,
    describe: () => "empty-antdigital-cookie",
    setCredential: () => undefined,
  };
}

describe("QR login session persistence", () => {

  it("keeps Ark csrfToken and session cookies across the login context close and the next refresh", async () => {
    const profileDir = path.join(TEMP_ROOT, "ark-profile");
    const cookieSource = arkCookieSource();
    const fetcher = { fetchQuota: vi.fn(async () => arkPayload()) };
    const service = new ArkService({
      cookieSource,
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });
    const collector = new ArkPlaywrightCollector({
      profileDir,
      headless: true,
      channel: "chrome",
      executablePath: undefined,
      pollIntervalMs: 0,
      loginTimeoutMs: 60_000,
      arkService: service,
      fetcher,
      cookieSource,
      now: () => new Date(NOW),
    });

    const status = await collector.startLogin({ reset: true });
    expect(status).toMatchObject({ loggedIn: true, loginState: "authenticated" });
    const jarPath = path.join(TEMP_ROOT, "ark-playwright-cookies.json");
    expect((await stat(jarPath)).mode & 0o777).toBe(0o600);
    const saved = JSON.parse(await readFile(jarPath, "utf8")) as {
      cookies: Array<{ name: string; expires: number }>;
    };
    expect(saved.cookies).toEqual([
      expect.objectContaining({ name: "csrfToken", expires: -1 }),
      expect.objectContaining({ name: "sessionid", expires: -1 }),
    ]);
    expect(browserMock.persistent.get(profileDir)).toEqual([]);

    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({ status: "ok" });
    expect(fetcher.fetchQuota).toHaveBeenLastCalledWith(
      expect.stringContaining("csrfToken=csrf-123"),
    );
    expect(fetcher.fetchQuota).toHaveBeenLastCalledWith(
      expect.stringContaining("sessionid=ark-session"),
    );
    expect(browserMock.launched.map((item) => item.login)).toEqual([true, false]);

    await collector.clearCredentials();
    await expect(access(jarPath)).rejects.toThrow();
  });
  it("keeps a Qiniu session cookie across the login context close and the next refresh", async () => {
    const profileDir = path.join(TEMP_ROOT, "qiniu-profile");
    const cookieSource = qiniuCookieSource();
    const fetcher = { fetchQuota: vi.fn(async () => qiniuPayload()) };
    const service = new QiniuService({
      cookieSource,
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });
    const collector = new QiniuPlaywrightCollector({
      profileDir,
      headless: true,
      channel: "chrome",
      executablePath: undefined,
      pollIntervalMs: 0,
      loginTimeoutMs: 60_000,
      qiniuService: service,
      fetcher,
      cookieSource,
      now: () => new Date(NOW),
    });

    const status = await collector.startLogin({ reset: true });
    expect(status).toMatchObject({ loggedIn: true, loginState: "authenticated" });
    const jarPath = path.join(TEMP_ROOT, "qiniu-playwright-cookies.json");
    expect((await stat(jarPath)).mode & 0o777).toBe(0o600);
    const saved = JSON.parse(await readFile(jarPath, "utf8")) as {
      cookies: Array<{ name: string; expires: number }>;
    };
    expect(saved.cookies).toEqual([
      expect.objectContaining({ name: "qiniu_session", expires: -1 }),
    ]);
    expect(browserMock.persistent.get(profileDir)).toEqual([]);

    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({ status: "ok" });
    expect(fetcher.fetchQuota).toHaveBeenLastCalledWith("qiniu_session=qiniu-session");
    expect(browserMock.launched.map((item) => item.login)).toEqual([true, false]);

    await collector.clearCredentials();
    await expect(access(jarPath)).rejects.toThrow();
  });

  it("keeps an AntDigital session cookie across the login context close and the next refresh", async () => {
    const profileDir = path.join(TEMP_ROOT, "antdigital-profile");
    const cookieSource = antCookieSource();
    const fetcher = { fetchQuota: vi.fn(async () => antPayload()) };
    const service = new AntDigitalService({
      cookieSource,
      fetcher,
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });
    const collector = new AntDigitalPlaywrightCollector({
      profileDir,
      headless: true,
      channel: "chrome",
      executablePath: undefined,
      pollIntervalMs: 0,
      loginTimeoutMs: 60_000,
      antdigitalService: service,
      fetcher,
      cookieSource,
      now: () => new Date(NOW),
    });

    const status = await collector.startLogin({ reset: true });
    expect(status).toMatchObject({ loggedIn: true, loginState: "authenticated" });
    const jarPath = path.join(TEMP_ROOT, "antdigital-playwright-cookies.json");
    expect((await stat(jarPath)).mode & 0o777).toBe(0o600);
    const saved = JSON.parse(await readFile(jarPath, "utf8")) as {
      cookies: Array<{ name: string; expires: number }>;
    };
    expect(saved.cookies).toEqual([
      expect.objectContaining({ name: "ant_session", expires: -1 }),
    ]);
    expect(browserMock.persistent.get(profileDir)).toEqual([]);

    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({ status: "ok" });
    expect(fetcher.fetchQuota).toHaveBeenLastCalledWith("ant_session=ant-session");
    expect(browserMock.launched.map((item) => item.login)).toEqual([true, false]);

    await collector.clearCredentials();
    await expect(access(jarPath)).rejects.toThrow();
  });

  it("restores a WorkBuddy session cookie on the next sync and clears it with credentials", async () => {
    const profileDir = path.join(TEMP_ROOT, "workbuddy-profile");
    const jarPath = path.join(TEMP_ROOT, "workbuddy-playwright-cookies.json");
    await mkdir(profileDir, { recursive: true });
    await writeFile(
      path.join(TEMP_ROOT, "workbuddy-playwright-session.json"),
      JSON.stringify({ lastSuccessAt: NOW.toISOString() }),
      "utf8",
    );
    await writePlaywrightCookieJar(
      jarPath,
      [
        {
          name: "wb_session",
          value: "workbuddy-session",
          domain: ".workbuddy.cn",
          path: "/",
          expires: -1,
          httpOnly: true,
          secure: true,
          sameSite: "Lax",
        },
      ],
      "workbuddy.cn",
    );
    const quotaService = new QuotaService({
      cookieSource: {
        getCookie: async () => null,
        describe: () => "empty-workbuddy-cookie",
        setCredential: () => undefined,
      },
      fetcher: {
        fetchQuota: vi.fn(async () => {
          throw new Error("direct fetch should not be used");
        }),
      },
      cacheTtlMs: 60_000,
      now: () => new Date(NOW),
    });
    const collector = new PlaywrightWorkBuddyCollector({
      profileDir,
      headless: true,
      channel: "chrome",
      executablePath: undefined,
      pollIntervalMs: 0,
      loginTimeoutMs: 60_000,
      quotaService,
      now: () => new Date(NOW),
    });

    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({ status: "ok" });
    expect(browserMock.persistent.get(profileDir)).toEqual([]);

    await collector.clearCredentials();
    await expect(access(jarPath)).rejects.toThrow();
  });

  it("restores a Trae session cookie on the next sync and clears it with credentials", async () => {
    const profileDir = path.join(TEMP_ROOT, "trae-profile");
    const jarPath = path.join(TEMP_ROOT, "trae-playwright-cookies.json");
    await mkdir(profileDir, { recursive: true });
    await writeFile(
      path.join(TEMP_ROOT, "trae-playwright-session.json"),
      JSON.stringify({ lastSuccessAt: NOW.toISOString() }),
      "utf8",
    );
    await writePlaywrightCookieJar(
      jarPath,
      [
        {
          name: "trae_session",
          value: "trae-session",
          domain: ".trae.cn",
          path: "/",
          expires: -1,
          httpOnly: true,
          secure: true,
          sameSite: "Lax",
        },
      ],
      "trae.cn",
    );
    const collector = new TraePlaywrightCollector({
      profileDir,
      headless: true,
      channel: "chrome",
      executablePath: undefined,
      pollIntervalMs: 0,
      loginTimeoutMs: 60_000,
      traeService: new TraeService({ now: () => new Date(NOW) }),
      now: () => new Date(NOW),
    });

    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({ status: "ok" });
    expect(browserMock.persistent.get(profileDir)).toEqual([]);

    await collector.clearCredentials();
    await expect(access(jarPath)).rejects.toThrow();
  });
});
