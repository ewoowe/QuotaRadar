import { mkdir, readFile, rm, writeFile, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import type { QiniuCookieSource } from "../src/providers/qiniu/cookie.js";
import { QiniuPlaywrightCollector } from "../src/services/qiniu-playwright-collector.js";
import { QiniuService } from "../src/services/qiniu-service.js";

const NOW = new Date("2027-01-01T07:00:00.000Z");
const TEMP_ROOT = path.join(os.tmpdir(), `quota-radar-qiniu-playwright-${process.pid}`);

beforeEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  await mkdir(TEMP_ROOT, { recursive: true });
});

afterEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
});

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

function cookieSource(getter: () => string | null): QiniuCookieSource & {
  setCredential(value: string | null): void;
} {
  return {
    getCookie: async () => getter(),
    describe: () => "test-qiniu-cookie",
    setCredential: () => undefined,
  };
}

function createCollector(options: {
  profileDir: string;
  cookie?: () => string | null;
  fetcher?: { fetchQuota: ReturnType<typeof vi.fn> };
}) {
  const cookieSourceObj = cookieSource(options.cookie ?? (() => "session=ok"));
  const fetcher = options.fetcher ?? { fetchQuota: vi.fn(async () => rawPayload()) };
  const service = new QiniuService({
    cookieSource: cookieSourceObj,
    fetcher,
    cacheTtlMs: 60_000,
    now: () => new Date(NOW),
  });
  const collector = new QiniuPlaywrightCollector({
    profileDir: options.profileDir,
    headless: true,
    channel: "chrome",
    executablePath: undefined,
    pollIntervalMs: 0,
    loginTimeoutMs: 60_000,
    qiniuService: service,
    fetcher,
    cookieSource: cookieSourceObj,
    now: () => new Date(NOW),
  });
  return { collector, service, fetcher, cookieSourceObj };
}

describe("QiniuPlaywrightCollector", () => {
  it("collects directly from a saved cookie without launching Chrome and persists the marker", async () => {
    const profileDir = path.join(TEMP_ROOT, "profile");
    const { collector, fetcher } = createCollector({ profileDir });

    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({
      status: "ok",
      snapshot: { provider: "qiniu", bucket: { source: "web_session" } },
    });
    expect(fetcher.fetchQuota).toHaveBeenCalledWith("session=ok");
    expect(collector.getStatus()).toMatchObject({
      loggedIn: true,
      loginState: "authenticated",
      loginActive: false,
      lastError: null,
    });
    const marker = path.join(TEMP_ROOT, "qiniu-playwright-session.json");
    const markerBody = JSON.parse(await readFile(marker, "utf8")) as {
      lastSuccessAt?: string;
    };
    expect(markerBody.lastSuccessAt).toBe(NOW.toISOString());
  });

  it("returns to the login state when the saved cookie is rejected", async () => {
    const profileDir = path.join(TEMP_ROOT, "profile");
    await mkdir(profileDir, { recursive: true });
    await writeFile(
      path.join(TEMP_ROOT, "qiniu-playwright-session.json"),
      JSON.stringify({ lastSuccessAt: NOW.toISOString() }),
      "utf8",
    );
    const fetcher = {
      fetchQuota: vi.fn(async () => {
        throw new ProviderError("AUTH_REQUIRED", "七牛云登录态已失效或 Cookie 无效。", {
          httpStatus: 401,
          retryable: false,
        });
      }),
    };
    const { collector, service } = createCollector({ profileDir, fetcher });

    expect(collector.getStatus().loggedIn).toBe(true);
    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({
      status: "auth_required",
      snapshot: null,
      error: { code: "QINIU_AUTH_REQUIRED" },
    });
    expect(service.peekSnapshot()).toBeNull();
    expect(collector.getStatus()).toMatchObject({
      loggedIn: false,
      loginState: "expired",
      loginActive: false,
      lastSyncAt: null,
    });
    await expect(
      access(path.join(TEMP_ROOT, "qiniu-playwright-session.json")),
    ).rejects.toThrow();
  });

  it("reports not logged in when no cookie and no profile exist", async () => {
    const profileDir = path.join(TEMP_ROOT, "missing-profile");
    const { collector, fetcher } = createCollector({
      profileDir,
      cookie: () => null,
    });

    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({
      status: "error",
      snapshot: null,
      error: { code: "QINIU_NOT_LOGGED_IN" },
    });
    expect(fetcher.fetchQuota).not.toHaveBeenCalled();
  });

  it("starts login through the saved cookie when it is still valid", async () => {
    const profileDir = path.join(TEMP_ROOT, "profile");
    const { collector, fetcher } = createCollector({ profileDir });

    const status = await collector.startLogin({ reset: false });
    expect(status).toMatchObject({
      loggedIn: true,
      loginState: "authenticated",
      loginActive: false,
    });
    expect(fetcher.fetchQuota).toHaveBeenCalledTimes(1);
  });

  it("clears the browser profile, marker, cached quota and login state", async () => {
    const profileDir = path.join(TEMP_ROOT, "profile");
    const marker = path.join(TEMP_ROOT, "qiniu-playwright-session.json");
    await mkdir(profileDir, { recursive: true });
    await writeFile(path.join(profileDir, "Cookies"), "dummy", "utf8");
    await writeFile(marker, JSON.stringify({ lastSuccessAt: NOW.toISOString() }), "utf8");
    const { collector, service } = createCollector({ profileDir });

    expect(collector.getStatus().loggedIn).toBe(true);
    await collector.syncNow();
    expect(service.peekSnapshot()).not.toBeNull();

    await collector.clearCredentials();
    expect(collector.getStatus()).toMatchObject({
      loggedIn: false,
      loginState: "idle",
      loginActive: false,
      lastSyncAt: null,
      hasScreenshot: false,
    });
    expect(service.peekSnapshot()).toBeNull();
    await expect(access(profileDir)).rejects.toThrow();
    await expect(access(marker)).rejects.toThrow();
  });
});
