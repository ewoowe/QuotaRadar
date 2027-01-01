import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderPlaywrightCollector } from "../src/browser/collector.js";
import type { BrowserProviderAdapter } from "../src/browser/types.js";
import type { CredentialSourceLike } from "../src/core/credential-source.js";
import { ProviderQuotaService } from "../src/core/quota-service.js";
import type { ProviderSnapshotBase } from "../src/core/types.js";

const NOW = new Date("2027-01-01T08:00:00.000Z");
const tempDirs: string[] = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

function createSnapshot(): ProviderSnapshotBase {
  return {
    provider: "demo",
    providerLabel: "Demo",
    fetchedAt: NOW.toISOString(),
    account: { isPaidUser: true },
    bucket: {
      key: "balance",
      label: "Balance",
      category: "cash_balance",
      unit: "credits",
      window: { type: "none" },
      limit: 10,
      used: 1,
      remaining: 9,
      source: "web_session",
      confidence: "exact",
      observedAt: NOW.toISOString(),
    },
    warnings: [],
    sourceNote: "",
  };
}

async function flushImmediate(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
}

describe("ProviderPlaywrightCollector auto-sync pause/resume", () => {
  it("stops scheduled sync when paused and resumes it when started again", async () => {
    vi.useFakeTimers();
    const dir = await mkdtemp(path.join(os.tmpdir(), "quota-radar-autosync-"));
    tempDirs.push(dir);
    const credentialSource: CredentialSourceLike = {
      getCredential: async () => "session=demo",
      describe: () => "test",
    };
    const quotaService = new ProviderQuotaService({
      codePrefix: "DEMO",
      notConfiguredMessage: "not configured",
      credentialSource,
      now: () => NOW,
    });
    const fetchSnapshot = vi.fn(async () => createSnapshot());
    const adapter: BrowserProviderAdapter = {
      id: "demo",
      errorPrefix: "DEMO",
      storagePrefix: "demo",
      entryUrl: "https://example.com",
      loginViewport: { width: 1280, height: 900 },
      syncViewport: { width: 480, height: 320 },
      messages: {
        starting: "starting",
        waiting: "waiting",
        timeout: "timeout",
        finishingLogin: "finishing",
        loginPendingStarting: "pending",
        loginPendingWaiting: "pending",
        notLoggedIn: "not logged in",
        syncNotLoggedIn: "not logged in",
        syncAuthRequired: "auth required",
        syncFallback: "fallback",
        parseErrorPrefix: "parse",
        flowName: "Demo",
      },
      direct: {
        mode: "snapshot",
        requiresCredential: true,
        fetchSnapshot,
      },
      collect: async () => ({ ok: false, message: "unused" }),
    };
    const collector = new ProviderPlaywrightCollector({
      profileDir: path.join(dir, "demo-profile"),
      headless: true,
      channel: "chrome",
      executablePath: undefined,
      pollIntervalMs: 1_000,
      loginTimeoutMs: 60_000,
      credentialSource,
      quotaService,
      adapter,
      now: () => NOW,
    });

    collector.startAutoSync();
    await flushImmediate();
    expect(fetchSnapshot).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchSnapshot).toHaveBeenCalledTimes(2);

    collector.stopAutoSync();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fetchSnapshot).toHaveBeenCalledTimes(2);

    collector.startAutoSync();
    await flushImmediate();
    expect(fetchSnapshot).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchSnapshot).toHaveBeenCalledTimes(4);

    collector.stopAutoSync();
    await collector.close();
  });
});
