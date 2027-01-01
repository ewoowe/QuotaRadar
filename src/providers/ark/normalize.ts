import { ProviderError } from "../../core/errors.js";
import type { ArkModelActivation, ArkSnapshot } from "../../core/types.js";
import type { ArkRawPayload } from "./client.js";
import { ARK_PROVIDER_LABEL, ARK_SOURCE_NOTE } from "./constants.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return null;
}

function readNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function isFreePackType(type: string | null): boolean {
  if (!type) {
    return false;
  }
  return type === "FreeInference" || type === "DataPermission";
}

function normalizeModel(
  item: Record<string, unknown>,
  index: number,
): ArkModelActivation {
  const foundationModelName =
    readString(item, ["FoundationModelName", "foundationModelName", "ModelName"]) ??
    `model-${index + 1}`;
  const displayName =
    readString(item, ["DisplayName", "displayName", "Name"]) ?? foundationModelName;
  const vendorName = readString(item, ["VendorName", "vendorName", "Vendor"]);
  const state = readString(item, ["State", "state", "Status"]);
  const normalizedState = state?.toLowerCase() ?? "";
  const active = ["available", "activated", "enabled", "opened"].includes(
    normalizedState,
  );

  const resourcePacks =
    Array.isArray(item.ResourcePackItems) && item.ResourcePackItems.length > 0
      ? item.ResourcePackItems
      : Array.isArray(item.FreeResourcePackItems)
        ? item.FreeResourcePackItems
        : [];
  let packTotal = 0;
  let packConsumed = 0;
  let packReclaimed = 0;
  for (const pack of resourcePacks) {
    if (!isRecord(pack)) {
      continue;
    }
    const type = readString(pack, ["Type", "type"]);
    if (!isFreePackType(type)) {
      continue;
    }
    const total = readNumber(pack, ["Total", "total"]);
    const consumed = readNumber(pack, ["Consumed", "consumed"]);
    const reclaimed = readNumber(pack, ["Reclaimed", "reclaimed"]);
    packTotal += total ?? 0;
    packConsumed += consumed ?? 0;
    packReclaimed += reclaimed ?? 0;
  }

  const usageRecord = isRecord(item.InferenceFreeUsage)
    ? item.InferenceFreeUsage
    : isRecord(item.InitialInferenceFreeUsage)
      ? item.InitialInferenceFreeUsage
      : null;
  const inferenceTotal = usageRecord ? readNumber(usageRecord, ["Total", "total"]) : null;
  const inferenceConsumed = usageRecord
    ? readNumber(usageRecord, ["Consumed", "consumed"])
    : null;

  const total = (inferenceTotal ?? 0) + packTotal;
  const used = (inferenceConsumed ?? 0) + packConsumed;
  const reclaimed = packReclaimed;
  const hasFreeUsage = total > 0 || used > 0 || reclaimed > 0;
  const remaining = Math.max(0, total - used - reclaimed);

  return {
    id: foundationModelName,
    foundationModelName,
    displayName,
    vendorName,
    state,
    active,
    hasFreeUsage,
    freeTotal: total > 0 ? total : null,
    freeUsed: total > 0 || used > 0 ? used : null,
    freeReclaimed: total > 0 || reclaimed > 0 ? reclaimed : null,
    freeRemaining: total > 0 ? remaining : null,
  };
}

export function normalizeArkSnapshot(
  raw: ArkRawPayload,
  fetchedAt: Date,
  source: "web_session" | "playwright" = "web_session",
): ArkSnapshot {
  if (!Array.isArray(raw.items)) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "火山方舟模型开通接口返回格式异常。",
    );
  }

  const observedAt = fetchedAt.toISOString();
  const warnings: string[] = [];
  const models: ArkModelActivation[] = [];
  let skipped = 0;

  for (const [index, item] of raw.items.entries()) {
    if (!isRecord(item)) {
      skipped += 1;
      continue;
    }
    models.push(normalizeModel(item, index));
  }

  if (skipped > 0) {
    warnings.push(`已忽略 ${skipped} 条无法识别的模型开通记录。`);
  }
  if (models.length === 0) {
    warnings.push("火山方舟未返回任何模型开通信息。");
  }
  if (
    raw.totalCount !== null &&
    raw.totalCount > models.length &&
    models.length > 0
  ) {
    warnings.push(
      `接口共有 ${raw.totalCount} 条模型记录，当前已获取 ${models.length} 条。`,
    );
  }

  let totalFreeTokens = 0;
  let totalFreeUsed = 0;
  let totalFreeReclaimed = 0;
  let totalFreeRemaining = 0;
  let activeModelCount = 0;
  let hasFreeUsageModel = false;
  for (const model of models) {
    if (model.active) {
      activeModelCount += 1;
    }
    if (model.freeTotal !== null) {
      hasFreeUsageModel = true;
      totalFreeTokens += model.freeTotal;
      totalFreeUsed += model.freeUsed ?? 0;
      totalFreeReclaimed += model.freeReclaimed ?? 0;
      totalFreeRemaining += model.freeRemaining ?? 0;
    }
  }

  if (models.length > 0 && !hasFreeUsageModel) {
    warnings.push("当前账号暂未查询到可用的免费推理额度。");
  }

  return {
    provider: "ark",
    providerLabel: ARK_PROVIDER_LABEL,
    fetchedAt: observedAt,
    account: {
      isPaidUser: null,
      displayName: null,
    },
    bucket: {
      key: "ark:free-tokens",
      label: "火山方舟免费推理额度",
      category: "included_allowance",
      unit: "tokens",
      window: { type: "none" },
      limit: totalFreeTokens,
      used: totalFreeUsed,
      remaining: totalFreeRemaining,
      source,
      confidence: "exact",
      observedAt,
    },
    totalFreeTokens,
    totalFreeUsed,
    totalFreeReclaimed,
    totalFreeRemaining,
    activeModelCount,
    totalModelCount: Math.max(models.length, raw.totalCount ?? 0),
    models,
    warnings,
    sourceNote: ARK_SOURCE_NOTE,
  };
}
