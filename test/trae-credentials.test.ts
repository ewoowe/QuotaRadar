import { mkdtemp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeTraeSnapshot } from "../src/providers/trae/normalize.js";
import { TraePlaywrightCollector } from "../src/services/trae-playwright-collector.js";
import { TraeService } from "../src/services/trae-service.js";

const tempDirs: string[] = [];

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "quota-radar-trae-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("Trae credential clearing", () => {
  it("removes the persistent profile, session marker and cached snapshot", async () => {
    const dir = await createTempDir();
    const profileDir = path.join(dir, "trae-profile");
    const markerPath = path.join(dir, "trae-playwright-session.json");
    await mkdir(profileDir, { recursive: true });
    await writeFile(path.join(profileDir, "Cookies"), "stub");
    await writeFile(
      markerPath,
      JSON.stringify({ lastSuccessAt: "2026-12-31T00:00:00.000Z" }),
    );

    const traeService = new TraeService();
    traeService.acceptSnapshot(
      normalizeTraeSnapshot({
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
      }),
    );

    const collector = new TraePlaywrightCollector({
      profileDir,
      headless: true,
      channel: "chrome",
      executablePath: undefined,
      pollIntervalMs: 300_000,
      loginTimeoutMs: 480_000,
      traeService,
    });
    expect(collector.getStatus().loggedIn).toBe(true);
    expect(collector.getStatus().lastSyncAt).toBe("2026-12-31T00:00:00.000Z");

    await collector.clearCredentials();

    expect(traeService.peekSnapshot()).toBeNull();
    expect(collector.getStatus()).toMatchObject({
      loggedIn: false,
      loginState: "idle",
      loginActive: false,
      syncing: false,
      lastSyncAt: null,
      lastError: null,
      error: null,
    });
    await expect(stat(profileDir)).rejects.toThrow();
    await expect(stat(markerPath)).rejects.toThrow();
  });
});
