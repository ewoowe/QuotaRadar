import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp, startEnabledAutoSync } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import type { PlaywrightController } from "../src/browser/types.js";
import type { PlatformSettingsStore } from "../src/core/platform-settings.js";
import { PlatformSettingsStore as Store } from "../src/core/platform-settings.js";
import type { ProviderRuntime } from "../src/providers/contracts.js";

const tempDirs: string[] = [];
const openApps: FastifyInstance[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "quota-radar-settings-api-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()));
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

function createConfig(platformSettingsFile?: string): AppConfig {
  return {
    host: "127.0.0.1",
    port: 0,
    logLevel: "silent",
    cacheTtlMs: 60_000,
    playwrightHeadless: true,
    playwrightChannel: "chrome",
    playwrightExecutablePath: undefined,
    playwrightPollMs: 300_000,
    playwrightLoginTimeoutMs: 480_000,
    platformSettingsFile,
    providers: {
      workbuddy: {},
      deepseek: {},
      trae: {},
      qoder: {},
      loomy: {},
      "doubao-work": {},
      antdigital: {},
      qiniu: {},
      ark: {},
    },
  };
}

function createBrowser(): PlaywrightController {
  return {
    getStatus: vi.fn(),
    startLogin: vi.fn(),
    cancelLogin: vi.fn(),
    getScreenshot: vi.fn(),
    syncNow: vi.fn(),
    startAutoSync: vi.fn(),
    stopAutoSync: vi.fn(),
    close: vi.fn(),
  };
}

function createApp(platformSettings?: PlatformSettingsStore) {
  const browser = createBrowser();
  const providers: Partial<Record<string, ProviderRuntime>> = {
    trae: { browser },
  };
  const config = createConfig();
  const app = buildApp({
    config,
    providers,
    ...(platformSettings ? { platformSettings } : {}),
  });
  openApps.push(app);
  return { app, browser };
}

describe("platform settings routes", () => {
  it("lists every platform as enabled by default", async () => {
    const { app } = createApp(new Store());
    const response = await app.inject({ method: "GET", url: "/api/platforms" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const body = response.json() as { platforms: Record<string, boolean> };
    expect(body.platforms).toMatchObject({
      workbuddy: true,
      deepseek: true,
      trae: true,
      qoder: true,
      loomy: true,
      "doubao-work": true,
      antdigital: true,
      qiniu: true,
      ark: true,
    });
  });

  it("persists toggle changes and stops/starts browser auto-sync without clearing credentials", async () => {
    const dir = await makeTempDir();
    const settingsFile = path.join(dir, "platform-settings.json");
    const credentialFile = path.join(dir, "trae.cookie");
    await writeFile(credentialFile, "session=keep-me", "utf8");
    const store = new Store(settingsFile);
    const { app, browser } = createApp(store);

    const disable = await app.inject({
      method: "PUT",
      url: "/api/platforms/trae",
      payload: { enabled: false },
    });
    expect(disable.statusCode).toBe(200);
    expect(disable.json()).toMatchObject({
      ok: true,
      id: "trae",
      enabled: false,
      platforms: { trae: false, workbuddy: true },
    });
    expect(browser.stopAutoSync).toHaveBeenCalledTimes(1);
    expect(browser.startAutoSync).not.toHaveBeenCalled();
    expect(await readFile(credentialFile, "utf8")).toBe("session=keep-me");

    const saved = JSON.parse(await readFile(settingsFile, "utf8")) as {
      platforms: Record<string, boolean>;
    };
    expect(saved.platforms.trae).toBe(false);

    const list = await app.inject({ method: "GET", url: "/api/platforms" });
    expect((list.json() as { platforms: Record<string, boolean> }).platforms.trae).toBe(
      false,
    );

    const enable = await app.inject({
      method: "PUT",
      url: "/api/platforms/trae",
      payload: { enabled: true },
    });
    expect(enable.statusCode).toBe(200);
    expect(enable.json()).toMatchObject({ ok: true, enabled: true });
    expect(browser.startAutoSync).toHaveBeenCalledTimes(1);
    expect(browser.stopAutoSync).toHaveBeenCalledTimes(1);
    expect(await readFile(credentialFile, "utf8")).toBe("session=keep-me");
  });

  it("rejects unknown platforms and invalid payloads", async () => {
    const { app, browser } = createApp(new Store());
    const unknown = await app.inject({
      method: "PUT",
      url: "/api/platforms/unknown",
      payload: { enabled: false },
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ error: { code: "UNKNOWN_PLATFORM" } });

    const invalid = await app.inject({
      method: "PUT",
      url: "/api/platforms/trae",
      payload: { enabled: "no" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: { code: "INVALID_ENABLED" } });
    expect(browser.stopAutoSync).not.toHaveBeenCalled();
  });

  it("starts auto-sync at startup only for enabled platforms", async () => {
    const store = new Store();
    await store.setEnabled("trae", false);
    const traeBrowser = createBrowser();
    const workbuddyBrowser = createBrowser();
    startEnabledAutoSync(
      { trae: { browser: traeBrowser }, workbuddy: { browser: workbuddyBrowser } },
      store,
    );
    expect(traeBrowser.startAutoSync).not.toHaveBeenCalled();
    expect(workbuddyBrowser.startAutoSync).toHaveBeenCalledTimes(1);
  });
});
