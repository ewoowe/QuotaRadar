import { ProviderError } from "../../core/errors.js";
import type { QuotaBucket, QuotaConfidence } from "../../core/types.js";
import type { TraePack, TraeSnapshot, TraeWindowUsage } from "./types.js";
import { TRAE_SOURCE_NOTE } from "./constants.js";

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : null;
}

function asRecordArray(value: unknown): RawRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map(asRecord)
    .filter((item): item is RawRecord => item !== null);
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return null;
}

function roundCredits(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseTimestamp(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const ms = value < 1e12 ? value * 1000 : value;
    return new Date(ms).toISOString();
  }
  if (typeof value === "string" && value.trim() !== "") {
    if (/^\d+$/.test(value.trim())) {
      const numeric = Number(value.trim());
      if (Number.isFinite(numeric) && numeric > 0) {
        return new Date(numeric < 1e12 ? numeric * 1000 : numeric).toISOString();
      }
    }
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return null;
}

function pickData(root: RawRecord | null): RawRecord | null {
  if (!root) {
    return null;
  }
  const data = asRecord(root.data);
  return data ?? root;
}

export interface TraeIngestPayload {
  entitlement?: unknown;
  usageWindow?: unknown;
  usageWindowError?: unknown;
  windowStartDate?: unknown;
  windowEndDate?: unknown;
}

export function normalizeTraeSnapshot(
  payload: unknown,
  fetchedAt: Date = new Date(),
): TraeSnapshot {
  const body = asRecord(payload);
  const entRoot = pickData(asRecord(body?.entitlement));
  if (!entRoot) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "Trae 权益接口返回格式异常。");
  }

  const rawPacks = asRecordArray(entRoot.user_entitlement_pack_list);
  const packs: TraePack[] = [];
  let sumTotal = 0;
  let sumUsed = 0;
  let sumRemaining = 0;
  let hasTotal = false;
  let hasUsed = false;
  let hasRemaining = false;
  let primaryPack: TraePack | null = null;
  let primaryScore = -1;

  for (const [index, pack] of rawPacks.entries()) {
    const base = asRecord(pack.entitlement_base_info) ?? {};
    const quota = asRecord(base.quota) ?? {};
    const usage = asRecord(pack.usage) ?? {};
    const entStatus = firstNumber(base.ent_status);
    if (entStatus !== null && entStatus === 2) {
      continue;
    }

    const limit = firstNumber(quota.credits_limit, base.credits_limit, pack.credits_limit);
    const used = firstNumber(usage.credits_amount, pack.used_credits_amount);
    if (limit === null && used === null) {
      continue;
    }
    const expiresAt = parseTimestamp(pack.expire_time ?? base.end_time ?? pack.end_time);
    const remaining =
      limit !== null ? roundCredits(Math.max(limit - (used ?? 0), 0)) : null;
    const productType = firstString(base.product_type, pack.product_type);
    const label =
      firstString(pack.display_desc, base.display_desc, pack.name, base.product_name) ??
      (productType !== null ? `Trae 积分包 ${productType}` : "Trae 积分包");
    const id =
      firstString(base.entitlement_id, pack.entitlement_id, pack.source_id) ??
      `trae-pack-${index}`;

    if (limit !== null) {
      sumTotal += limit;
      hasTotal = true;
    }
    if (used !== null) {
      sumUsed += used;
      hasUsed = true;
    }
    if (remaining !== null) {
      sumRemaining += remaining;
      hasRemaining = true;
    }

    // Used-up packs still contribute to current quota totals above, but are
    // not exposed in the visible pack list.
    const exhausted =
      remaining !== null && remaining <= 0
        ? true
        : limit !== null && used !== null && used >= limit;
    if (exhausted) {
      continue;
    }

    const parsedPack: TraePack = {
      id,
      label,
      productType,
      total: limit !== null ? roundCredits(limit) : null,
      used: used !== null ? roundCredits(used) : null,
      remaining,
      expiresAt,
    };
    packs.push(parsedPack);

    const score = limit ?? -1;
    if (score > primaryScore) {
      primaryScore = score;
      primaryPack = parsedPack;
    }
  }

  const usageSummary = asRecord(entRoot.usage_summary);
  const balanceSummary = asRecordArray(entRoot.balance_summary);

  const fallbackLimit = firstNumber(usageSummary?.total_amount);
  const fallbackUsed = firstNumber(usageSummary?.consumed_amount);

  let limit: number | null = hasTotal ? roundCredits(sumTotal) : fallbackLimit;
  let used: number | null = hasUsed ? roundCredits(sumUsed) : fallbackUsed;
  let remaining: number | null = hasRemaining ? roundCredits(sumRemaining) : null;

  if (remaining === null && balanceSummary.length > 0) {
    const traeBalance =
      balanceSummary.find(
        (item) =>
          typeof item.source === "string" && item.source.toLowerCase().includes("trae"),
      ) ?? balanceSummary[0];
    const balance = traeBalance
      ? firstNumber(traeBalance.total_balance, traeBalance.remaining_balance)
      : null;
    if (balance !== null) {
      remaining = roundCredits(balance);
    }
  }

  if (remaining === null && limit !== null && used !== null) {
    remaining = roundCredits(Math.max(limit - used, 0));
  }
  if (limit === null && remaining !== null && used !== null) {
    limit = roundCredits(remaining + used);
  }
  if (limit !== null && remaining !== null) {
    // Keep limit / used / remaining internally consistent for the progress bar.
    used = roundCredits(Math.max(limit - remaining, 0));
  }

  if (limit === null && remaining === null) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "Trae 权益接口未返回可用的积分数据。",
    );
  }

  const observedAt = fetchedAt.toISOString();
  const confidence: QuotaConfidence =
    limit !== null && remaining !== null ? "exact" : "derived";

  const bucket: QuotaBucket = {
    key: "trae:credits",
    label: "Trae 积分",
    category: "included_allowance",
    unit: "credits",
    window: primaryPack?.expiresAt
      ? { type: "fixed", start: null, end: primaryPack.expiresAt, resetAt: primaryPack.expiresAt }
      : { type: "none" },
    limit,
    used,
    remaining,
    source: "playwright",
    confidence,
    observedAt,
  };

  const windowRoot = pickData(asRecord(body?.usageWindow));
  const windowTotal = windowRoot
    ? firstNumber(windowRoot.total_usage_amount, windowRoot.totalUsage)
    : null;
  const windowStart =
    firstString(windowRoot?.start_date, windowRoot?.startDate, body?.windowStartDate) ?? "";
  const windowEnd =
    firstString(windowRoot?.end_date, windowRoot?.endDate, body?.windowEndDate) ?? "";
  const windowUsage: TraeWindowUsage | null =
    windowRoot && windowTotal !== null
      ? {
          startDate: windowStart,
          endDate: windowEnd,
          totalUsage: roundCredits(windowTotal),
        }
      : null;

  const warnings: string[] = [];
  if (typeof body?.usageWindowError === "string" && body.usageWindowError.trim() !== "") {
    warnings.push("Trae 用量窗口接口暂不可用，周期消耗数据可能缺失。");
  }

  const primary = primaryPack as TraePack | null;
  const sortedPacks = [...packs].sort((left, right) => {
    const leftTime = left.expiresAt ? Date.parse(left.expiresAt) : Number.MAX_SAFE_INTEGER;
    const rightTime = right.expiresAt ? Date.parse(right.expiresAt) : Number.MAX_SAFE_INTEGER;
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    return (right.remaining ?? 0) - (left.remaining ?? 0);
  });

  return {
    provider: "trae",
    providerLabel: "Trae CN",
    fetchedAt: observedAt,
    account: { isPaidUser: null },
    bucket,
    planName: primary?.label ?? null,
    planExpiresAt: primary?.expiresAt ?? null,
    windowUsage,
    packs: sortedPacks,
    warnings,
    sourceNote: TRAE_SOURCE_NOTE,
  };
}
