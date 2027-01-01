import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ProviderId } from "../providers/contracts.js";
import { providerManifests } from "../providers/registry.js";

type ProviderEnabledMap = Record<ProviderId, boolean>;

interface PlatformSettingsFile {
  platforms?: Partial<Record<string, unknown>>;
}

function createDefaultMap(): ProviderEnabledMap {
  const map = {} as ProviderEnabledMap;
  for (const manifest of providerManifests) {
    map[manifest.id] = true;
  }
  return map;
}

function isProviderId(value: string): value is ProviderId {
  return providerManifests.some((manifest) => manifest.id === value);
}

async function writeSettingsFile(
  filePath: string,
  platforms: ProviderEnabledMap,
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(
    tempPath,
    `${JSON.stringify({ platforms }, null, 2)}\n`,
    "utf8",
  );
  await rename(tempPath, filePath);
}

/**
 * Persists the per-platform enable switch. Disabled platforms keep their
 * credential files and browser profiles; only auto-sync and frontend polling
 * stop. Defaults to enabled when the file is missing or malformed.
 */
export class PlatformSettingsStore {
  private readonly filePath: string | undefined;
  private readonly enabled: ProviderEnabledMap;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(filePath?: string) {
    this.filePath = filePath;
    this.enabled = createDefaultMap();
    if (filePath) {
      this.loadFromDisk(filePath);
    }
  }

  private loadFromDisk(filePath: string): void {
    try {
      if (!existsSync(filePath)) {
        return;
      }
      const parsed = JSON.parse(readFileSync(filePath, "utf8")) as PlatformSettingsFile;
      const platforms = parsed?.platforms;
      if (!platforms || typeof platforms !== "object") {
        return;
      }
      for (const manifest of providerManifests) {
        const value = platforms[manifest.id];
        if (typeof value === "boolean") {
          this.enabled[manifest.id] = value;
        }
      }
    } catch {
      // Corrupt settings fall back to all platforms enabled.
    }
  }

  isEnabled(id: string): boolean {
    return isProviderId(id) ? this.enabled[id] : true;
  }

  all(): ProviderEnabledMap {
    return { ...this.enabled };
  }

  async setEnabled(id: ProviderId, enabled: boolean): Promise<void> {
    if (!isProviderId(id)) {
      throw new Error(`Unknown provider: ${id}`);
    }
    const filePath = this.filePath;
    const task = this.writeChain.then(async () => {
      const previous = this.enabled[id];
      this.enabled[id] = enabled;
      if (!filePath) {
        return;
      }
      try {
        await writeSettingsFile(filePath, this.all());
      } catch (error) {
        this.enabled[id] = previous;
        throw error;
      }
    });
    this.writeChain = task.catch(() => undefined);
    await task;
  }
}
