import type { ProviderId, ProviderManifest } from "./contracts.js";
import { antdigitalManifest } from "./antdigital/adapter.js";
import { arkManifest } from "./ark/adapter.js";
import { deepseekManifest } from "./deepseek/adapter.js";
import { doubaoWorkManifest } from "./doubao-work/adapter.js";
import { loomyManifest } from "./loomy/adapter.js";
import { qiniuManifest } from "./qiniu/adapter.js";
import { qoderManifest } from "./qoder/adapter.js";
import { traeManifest } from "./trae/adapter.js";
import { workbuddyManifest } from "./workbuddy/adapter.js";

export const providerManifests: readonly ProviderManifest[] = [
  workbuddyManifest,
  deepseekManifest,
  traeManifest,
  qoderManifest,
  loomyManifest,
  doubaoWorkManifest,
  antdigitalManifest,
  qiniuManifest,
  arkManifest,
];

const manifestById = new Map<string, ProviderManifest>(
  providerManifests.map((manifest) => [manifest.id, manifest]),
);

export function getProviderManifest(id: string): ProviderManifest | undefined {
  return manifestById.get(id);
}

export function getProviderManifestOrThrow(id: ProviderId | string): ProviderManifest {
  const manifest = manifestById.get(id);
  if (!manifest) {
    throw new Error(`Unknown provider manifest: ${id}`);
  }
  return manifest;
}
