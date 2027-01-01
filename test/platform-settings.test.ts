import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PlatformSettingsStore } from "../src/core/platform-settings.js";
import { providerManifests } from "../src/providers/registry.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "quota-radar-settings-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("PlatformSettingsStore", () => {
  it("defaults every known platform to enabled", () => {
    const store = new PlatformSettingsStore();
    const platforms = store.all();
    for (const manifest of providerManifests) {
      expect(platforms[manifest.id]).toBe(true);
      expect(store.isEnabled(manifest.id)).toBe(true);
    }
  });

  it("persists disabled platforms and reloads them in a new store", async () => {
    const dir = await makeTempDir();
    const filePath = path.join(dir, "nested", "platform-settings.json");
    const store = new PlatformSettingsStore(filePath);

    await store.setEnabled("trae", false);
    await store.setEnabled("deepseek", false);
    expect(store.isEnabled("trae")).toBe(false);
    expect(store.isEnabled("workbuddy")).toBe(true);

    const saved = JSON.parse(await readFile(filePath, "utf8")) as {
      platforms: Record<string, boolean>;
    };
    expect(saved.platforms.trae).toBe(false);
    expect(saved.platforms.deepseek).toBe(false);
    expect(saved.platforms.workbuddy).toBe(true);

    const reloaded = new PlatformSettingsStore(filePath);
    expect(reloaded.isEnabled("trae")).toBe(false);
    expect(reloaded.isEnabled("deepseek")).toBe(false);
    expect(reloaded.isEnabled("ark")).toBe(true);

    await reloaded.setEnabled("trae", true);
    const reloadedAgain = new PlatformSettingsStore(filePath);
    expect(reloadedAgain.isEnabled("trae")).toBe(true);
    expect(reloadedAgain.isEnabled("deepseek")).toBe(false);
  });

  it("falls back to all enabled when the settings file is malformed", async () => {
    const dir = await makeTempDir();
    const filePath = path.join(dir, "platform-settings.json");
    await writeFile(filePath, "{not-json", "utf8");
    const store = new PlatformSettingsStore(filePath);
    for (const manifest of providerManifests) {
      expect(store.isEnabled(manifest.id)).toBe(true);
    }
  });
});
