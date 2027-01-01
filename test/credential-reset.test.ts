import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeepSeekApiKeySource } from "../src/providers/deepseek/api-key.js";
import { QoderCookieSource } from "../src/providers/qoder/cookie.js";
import { LoomyCookieSource } from "../src/providers/loomy/cookie.js";
import { AntDigitalCookieSource } from "../src/providers/antdigital/cookie.js";
import { DoubaoWorkCookieSource } from "../src/providers/doubao-work/cookie.js";
import { WorkBuddyCookieSource } from "../src/providers/workbuddy/cookie.js";
import type { QoderDirectClient } from "../src/providers/qoder/client.js";
import type { LoomyDirectClient } from "../src/providers/loomy/client.js";
import type { DoubaoWorkDirectClient } from "../src/providers/doubao-work/client.js";
import type { ProviderSnapshot } from "../src/core/types.js";
import { normalizeQoderSnapshot } from "../src/providers/qoder/normalize.js";
import { normalizeLoomySnapshot } from "../src/providers/loomy/normalize.js";
import { normalizeDoubaoWorkSnapshot } from "../src/providers/doubao-work/normalize.js";
import { QoderService } from "../src/services/qoder-service.js";
import { LoomyService } from "../src/services/loomy-service.js";
import { DoubaoWorkService } from "../src/services/doubao-work-service.js";
import { QoderPlaywrightCollector } from "../src/services/qoder-playwright-collector.js";
import { LoomyPlaywrightCollector } from "../src/services/loomy-playwright-collector.js";
import { DoubaoWorkPlaywrightCollector } from "../src/services/doubao-work-playwright-collector.js";

const TEMP_ROOT = path.join(os.tmpdir(), `quota-radar-cred-${process.pid}`);

beforeEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  await mkdir(TEMP_ROOT, { recursive: true });
});

afterEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
});

function qoderSnapshot(): ProviderSnapshot {
  return normalizeQoderSnapshot({
    usage: { total_quota: { quota_summary: { limit_value: 500, used_value: 50 } } },
    userPlan: { plan_tier: "pro" },
    userPlanError: null,
  });
}

function loomySnapshot(): ProviderSnapshot {
  return normalizeLoomySnapshot({
    me: { userId: "1", phone: "182****5089" },
    summary: {
      permanent: 10,
      daily: 5,
      dailyCheckIn: {
        status: "claimed",
        amount: 5,
        businessDate: "2027-01-01",
        resetsAt: null,
      },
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
  });
}

function doubaoSnapshot(): ProviderSnapshot {
  return normalizeDoubaoWorkSnapshot({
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
}

function authEnvelope() {
  return {
    status: "auth_required" as const,
    snapshot: null,
    stale: false,
    cached: false,
    checkedAt: "2027-01-01T00:00:00.000Z",
    error: { code: "AUTH_REQUIRED", message: "Cookie 已失效，请重新登录。" },
  };
}

describe("credential sources runtime overrides", () => {
  it("lets dashboard save/clear override env and file until restart", async () => {
    const keyFile = path.join(TEMP_ROOT, "deepseek.api_key");
    const keySource = new DeepSeekApiKeySource({ apiKey: "sk-env", file: keyFile });
    expect(await keySource.getApiKey()).toBe("sk-env");
    keySource.setApiKey("Authorization: Bearer sk-runtime");
    expect(await keySource.getApiKey()).toBe("sk-runtime");
    keySource.setApiKey(null);
    expect(await keySource.getApiKey()).toBeNull();
    expect(keySource.describe()).toBe("cleared");

    const wbFile = path.join(TEMP_ROOT, "workbuddy.cookie");
    const wbSource = new WorkBuddyCookieSource({ cookie: "session=env", file: wbFile });
    expect(await wbSource.getCookie()).toBe("session=env");
    wbSource.setCredential("Cookie: session=runtime; foo=bar");
    expect(await wbSource.getCookie()).toBe("session=runtime; foo=bar");
    wbSource.setCredential(null);
    expect(await wbSource.getCookie()).toBeNull();
    expect(wbSource.describe()).toBe("cleared");

    const qoderFile = path.join(TEMP_ROOT, "qoder.cookie");
    const qoderSource = new QoderCookieSource({
      cookie: "qoder_csrf_token=env",
      file: qoderFile,
    });
    expect(await qoderSource.getCookie()).toBe("qoder_csrf_token=env");
    qoderSource.setCredential("Cookie: qoder_csrf_token=new");
    expect(await qoderSource.getCookie()).toBe("qoder_csrf_token=new");
    qoderSource.setCredential(null);
    expect(await qoderSource.getCookie()).toBeNull();

    const loomyFile = path.join(TEMP_ROOT, "loomy.cookie");
    const loomySource = new LoomyCookieSource({
      cookie: "loomy_web_session=env",
      file: loomyFile,
    });
    expect(await loomySource.getCookie()).toBe("loomy_web_session=env");
    loomySource.setCredential("Cookie: loomy_web_session=new");
    expect(await loomySource.getCookie()).toBe("loomy_web_session=new");
    loomySource.setCredential(null);
    expect(await loomySource.getCookie()).toBeNull();

    const antdigitalFile = path.join(TEMP_ROOT, "antdigital.cookie");
    const antdigitalSource = new AntDigitalCookieSource({
      cookie: "session=env; alid=1",
      file: antdigitalFile,
    });
    expect(await antdigitalSource.getCookie()).toBe("session=env; alid=1");
    antdigitalSource.setCredential("Cookie: session=new; alid=2");
    expect(await antdigitalSource.getCookie()).toBe("session=new; alid=2");
    antdigitalSource.setCredential(null);
    expect(await antdigitalSource.getCookie()).toBeNull();
    expect(antdigitalSource.describe()).toBe("cleared");

    const doubaoFile = path.join(TEMP_ROOT, "doubao.cookie");
    const doubaoSource = new DoubaoWorkCookieSource({
      cookie: "sessionid=env",
      file: doubaoFile,
    });
    expect(await doubaoSource.getCookie()).toBe("sessionid=env");
    doubaoSource.setCredential("Cookie: sessionid=new; sid_tt=tt");
    expect(await doubaoSource.getCookie()).toBe("sessionid=new; sid_tt=tt");
    doubaoSource.setCredential(null);
    expect(await doubaoSource.getCookie()).toBeNull();
    expect(await readFile(keyFile, "utf8").catch(() => null)).toBeNull();
  });
});

type ClearableController = {
  clearCredentials(): Promise<void>;
  syncWithDirectCookie(): Promise<unknown>;
  getStatus(): { loggedIn: boolean; loginState: string; error: string | null };
  close(): Promise<void>;
};

describe("collectors return to login on invalid cookie and clear credentials", () => {
  async function verifyCollector(options: {
    name: string;
    profileDir: string;
    markerName: string;
    service: QoderService | LoomyService | DoubaoWorkService;
    snapshot: ProviderSnapshot;
    createCollector: (directClient: unknown) => ClearableController;
  }) {
    const markerPath = path.join(TEMP_ROOT, options.markerName);
    await mkdir(options.profileDir, { recursive: true });
    await writeFile(path.join(options.profileDir, "dummy"), "profile", "utf8");
    await writeFile(markerPath, JSON.stringify({ lastSuccessAt: "2026-12-31T00:00:00.000Z" }), "utf8");
    options.service.acceptSnapshot(options.snapshot as never);

    const directClient = { fetchSnapshot: vi.fn(async () => authEnvelope()) };
    const collector = options.createCollector(directClient);
    expect(collector.getStatus().loggedIn).toBe(true);

    const envelope = await collector.syncWithDirectCookie();
    expect(envelope).toMatchObject({ status: "auth_required", snapshot: null });
    expect(options.service.peekSnapshot()).toBeNull();
    expect(collector.getStatus()).toMatchObject({
      loggedIn: false,
      loginState: "expired",
      error: "Cookie 已失效，请重新登录。",
    });
    await expect(readFile(markerPath, "utf8")).rejects.toThrow();

    // Recreate a logged-in state and verify clearCredentials removes everything.
    await mkdir(options.profileDir, { recursive: true });
    await writeFile(path.join(options.profileDir, "dummy"), "profile", "utf8");
    await writeFile(markerPath, JSON.stringify({ lastSuccessAt: "2026-12-31T00:00:00.000Z" }), "utf8");
    options.service.acceptSnapshot(options.snapshot as never);
    await collector.clearCredentials();
    expect(options.service.peekSnapshot()).toBeNull();
    expect(collector.getStatus()).toMatchObject({
      loggedIn: false,
      loginState: "idle",
      error: null,
    });
    await expect(readFile(markerPath, "utf8")).rejects.toThrow();
    await expect(readFile(path.join(options.profileDir, "dummy"), "utf8")).rejects.toThrow();
    await collector.close();
  }

  it("resets Qoder CN session and snapshot on invalid cookie and clear", async () => {
    const service = new QoderService();
    const profileDir = path.join(TEMP_ROOT, "qoder-profile");
    await verifyCollector({
      name: "qoder",
      profileDir,
      markerName: "qoder-playwright-session.json",
      service,
      snapshot: qoderSnapshot(),
      createCollector: (directClient) =>
        new QoderPlaywrightCollector({
          profileDir,
          headless: true,
          channel: "chrome",
          executablePath: undefined,
          pollIntervalMs: 0,
          loginTimeoutMs: 1_000,
          qoderService: service,
          cookieSource: {
            getCookie: async () => "qoder_csrf_token=test",
            describe: () => "test",
          },
          directClient: directClient as unknown as QoderDirectClient,
          now: () => new Date("2027-01-01T00:00:00.000Z"),
        }),
    });
  });

  it("resets Loomy session and snapshot on invalid cookie and clear", async () => {
    const service = new LoomyService();
    const profileDir = path.join(TEMP_ROOT, "loomy-profile");
    await verifyCollector({
      name: "loomy",
      profileDir,
      markerName: "loomy-playwright-session.json",
      service,
      snapshot: loomySnapshot(),
      createCollector: (directClient) =>
        new LoomyPlaywrightCollector({
          profileDir,
          headless: true,
          channel: "chrome",
          executablePath: undefined,
          pollIntervalMs: 0,
          loginTimeoutMs: 1_000,
          loomyService: service,
          cookieSource: {
            getCookie: async () => "loomy_web_session=test",
            describe: () => "test",
          },
          directClient: directClient as unknown as LoomyDirectClient,
          now: () => new Date("2027-01-01T00:00:00.000Z"),
        }),
    });
  });

  it("resets Doubao Work session and snapshot on invalid cookie and clear", async () => {
    const service = new DoubaoWorkService();
    const profileDir = path.join(TEMP_ROOT, "doubao-profile");
    await verifyCollector({
      name: "doubao",
      profileDir,
      markerName: "doubao-work-playwright-session.json",
      service,
      snapshot: doubaoSnapshot(),
      createCollector: (directClient) =>
        new DoubaoWorkPlaywrightCollector({
          profileDir,
          headless: true,
          channel: "chrome",
          executablePath: undefined,
          pollIntervalMs: 0,
          loginTimeoutMs: 1_000,
          doubaoWorkService: service,
          cookieSource: {
            getCookie: async () => "sessionid=test; sid_tt=tt",
            describe: () => "test",
          },
          directClient: directClient as unknown as DoubaoWorkDirectClient,
          now: () => new Date("2027-01-01T00:00:00.000Z"),
        }),
    });
  });
});
