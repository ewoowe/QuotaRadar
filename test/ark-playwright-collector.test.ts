import { mkdir, readFile, rm, writeFile, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import type { ArkCookieSource } from "../src/providers/ark/cookie.js";
import { ArkPlaywrightCollector } from "../src/services/ark-playwright-collector.js";
import { ArkService } from "../src/services/ark-service.js";

const NOW = new Date("2027-01-01T07:00:00.000Z");
const TEMP_ROOT = path.join(os.tmpdir(), `quota-radar-ark-playwright-${process.pid}`);

beforeEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  await mkdir(TEMP_ROOT, { recursive: true });
});

afterEach(async () => {
  await rm(TEMP_ROOT, { recursive: true, force: true });
});

function rawPayload() {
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

function cookieSource(getter: () => string | null): ArkCookieSource & {
  setCredential(value: string | null): void;
} {
  return {
    getCookie: async () => getter(),
    describe: () => "test-ark-cookie",
    setCredential: () => undefined,
  };
}

function createCollector(options: {
  profileDir: string;
  cookie?: () => string | null;
  fetcher?: { fetchQuota: ReturnType<typeof vi.fn> };
}) {
  const cookieSourceObj = cookieSource(options.cookie ?? (() => "csrfToken=csrf-123; sessionid=ok"));
  const fetcher = options.fetcher ?? { fetchQuota: vi.fn(async () => rawPayload()) };
  const service = new ArkService({
    cookieSource: cookieSourceObj,
    fetcher,
    cacheTtlMs: 60_000,
    now: () => new Date(NOW),
  });
  const collector = new ArkPlaywrightCollector({
    profileDir: options.profileDir,
    headless: true,
    channel: "chrome",
    executablePath: undefined,
    pollIntervalMs: 0,
    loginTimeoutMs: 60_000,
    arkService: service,
    fetcher,
    cookieSource: cookieSourceObj,
    now: () => new Date(NOW),
  });
  return { collector, service, fetcher, cookieSourceObj };
}

describe("ArkPlaywrightCollector", () => {
  it("collects directly from a saved cookie without launching Chrome and persists the marker", async () => {
    const profileDir = path.join(TEMP_ROOT, "profile");
    const { collector, fetcher } = createCollector({ profileDir });

    const envelope = await collector.syncNow();
    expect(envelope).toMatchObject({
      status: "ok",
      snapshot: { provider: "ark", bucket: { source: "web_session" } },
    });
    expect(fetcher.fetchQuota).toHaveBeenCalledWith("csrfToken=csrf-123; sessionid=ok");
    expect(collector.getStatus()).toMatchObject({
      loggedIn: true,
      loginState: "authenticated",
      loginActive: false,
      lastError: null,
    });
    const marker = path.join(TEMP_ROOT, "ark-playwright-session.json");
    const markerBody = JSON.parse(await readFile(marker, "utf8")) as {
      lastSuccessAt?: string;
    };
    expect(markerBody.lastSuccessAt).toBe(NOW.toISOString());
  });

  it("returns to the login state when the saved cookie is rejected", async () => {
    const profileDir = path.join(TEMP_ROOT, "profile");
    await mkdir(profileDir, { recursive: true });
    await writeFile(
      path.join(TEMP_ROOT, "ark-playwright-session.json"),
      JSON.stringify({ lastSuccessAt: NOW.toISOString() }),
      "utf8",
    );
    const fetcher = {
      fetchQuota: vi.fn(async () => {
        throw new ProviderError("AUTH_REQUIRED", "火山方舟登录态已失效或 Cookie 无效。", {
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
      error: { code: "ARK_AUTH_REQUIRED" },
    });
    expect(service.peekSnapshot()).toBeNull();
    expect(collector.getStatus()).toMatchObject({
      loggedIn: false,
      loginState: "expired",
      loginActive: false,
      lastSyncAt: null,
    });
    await expect(
      access(path.join(TEMP_ROOT, "ark-playwright-session.json")),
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
      error: { code: "ARK_NOT_LOGGED_IN" },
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
    const marker = path.join(TEMP_ROOT, "ark-playwright-session.json");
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
