import { ProviderError } from "../../core/errors.js";
import type { QuotaBucket, QuotaConfidence } from "../../core/types.js";
import type {
  DoubaoWorkPack,
  DoubaoWorkPackKind,
  DoubaoWorkSnapshot,
} from "./types.js";
import { DOUBAO_WORK_SOURCE_NOTE } from "./constants.js";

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

function parseAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const cleaned = value.replace(/[,\s]/g, "");
    if (cleaned === "") {
      return null;
    }
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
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

function roundPoints(value: number): number {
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

function defaultPackLabel(kind: DoubaoWorkPackKind): string {
  if (kind === "plan") {
    return "套餐额度";
  }
  if (kind === "gift") {
    return "赠送额度";
  }
  return "额度包";
}

export interface DoubaoWorkIngestPayload {
  overview?: unknown;
}

export function normalizeDoubaoWorkSnapshot(
  payload: unknown,
  fetchedAt: Date = new Date(),
): DoubaoWorkSnapshot {
  const body = asRecord(payload);
  if (!body) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "豆包工作额度接口返回格式异常。");
  }
  const overviewSource = asRecord(body.overview) ?? body;
  const root = pickData(overviewSource);
  if (!root) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "豆包工作额度接口返回格式异常。");
  }

  const rawEntitlements: Array<{ raw: RawRecord; kind: DoubaoWorkPackKind }> = [];
  for (const group of asRecordArray(root.package_entitlement_groups)) {
    for (const entitlement of asRecordArray(group.entitlements)) {
      rawEntitlements.push({ raw: entitlement, kind: "plan" });
    }
  }
  for (const group of asRecordArray(root.quota_package_entitlement_groups)) {
    for (const entitlement of asRecordArray(group.entitlements)) {
      rawEntitlements.push({ raw: entitlement, kind: "other" });
    }
  }
  for (const group of asRecordArray(root.enterprise_package_entitlement_groups)) {
    for (const entitlement of asRecordArray(group.entitlements)) {
      rawEntitlements.push({ raw: entitlement, kind: "other" });
    }
  }
  for (const entitlement of asRecordArray(root.incentive_quota_entitlements)) {
    rawEntitlements.push({ raw: entitlement, kind: "gift" });
  }
  for (const entitlement of asRecordArray(root.entitlements)) {
    const skuKey = firstString(entitlement.sku_key) ?? "";
    const label = firstString(
      asRecord(entitlement.display)?.title,
      asRecord(entitlement.display)?.name,
      entitlement.display_name,
      entitlement.name,
      entitlement.title,
    );
    const kind: DoubaoWorkPackKind =
      skuKey.includes("activity") || (label ?? "").includes("赠送")
        ? "gift"
        : "other";
    rawEntitlements.push({ raw: entitlement, kind });
  }

  const packs: DoubaoWorkPack[] = [];
  const dedupe = new Set<string>();
  let sumTotal = 0;
  let sumUsed = 0;
  let sumRemaining = 0;
  let hasTotal = false;
  let hasUsed = false;
  let hasRemaining = false;
  let planRemainingSum = 0;
  let hasPlanRemaining = false;
  let giftRemainingSum = 0;
  let hasGiftRemaining = false;

  for (const [index, entry] of rawEntitlements.entries()) {
    const { raw, kind } = entry;
    const display = asRecord(raw.display);
    const label =
      firstString(
        display?.title,
        display?.name,
        raw.display_name,
        raw.name,
        raw.title,
      ) ?? defaultPackLabel(kind);
    const total = parseAmount(raw.total_amount);
    const used = parseAmount(raw.used_amount);
    if (total === null && used === null) {
      continue;
    }
    const expiresAt = parseTimestamp(raw.end_time ?? raw.subscription_end_time);
    const remaining =
      total !== null ? roundPoints(Math.max(total - (used ?? 0), 0)) : null;
    const skuKey = firstString(raw.sku_key);
    const id = `${skuKey ?? "entitlement"}:${expiresAt ?? "no-expiry"}:${index}`;
    const key = `${kind}|${skuKey ?? ""}|${expiresAt ?? ""}|${total ?? ""}|${used ?? ""}|${label}`;
    if (dedupe.has(key)) {
      continue;
    }
    dedupe.add(key);

    packs.push({
      id,
      label,
      kind,
      total: total !== null ? roundPoints(total) : null,
      used: used !== null ? roundPoints(used) : null,
      remaining,
      expiresAt,
    });

    if (total !== null) {
      sumTotal += total;
      hasTotal = true;
    }
    if (used !== null) {
      sumUsed += used;
      hasUsed = true;
    }
    if (remaining !== null) {
      sumRemaining += remaining;
      hasRemaining = true;
      if (kind === "plan") {
        planRemainingSum += remaining;
        hasPlanRemaining = true;
      } else if (kind === "gift") {
        giftRemainingSum += remaining;
        hasGiftRemaining = true;
      }
    }
  }

  const overview = asRecord(root.quota_balance_overview) ?? {};
  const overviewTotalRemaining = parseAmount(overview.total_remaining_amount);
  let planSummaryRemaining: number | null = null;
  let giftSummaryRemaining: number | null = null;
  for (const summary of asRecordArray(overview.summaries)) {
    const remaining = parseAmount(summary.remaining_amount);
    if (remaining === null) {
      continue;
    }
    const category = firstNumber(summary.category);
    const title = firstString(summary.title) ?? "";
    if (category === 1 || title.includes("套餐")) {
      planSummaryRemaining = (planSummaryRemaining ?? 0) + remaining;
    } else if (category === 3 || title.includes("赠送")) {
      giftSummaryRemaining = (giftSummaryRemaining ?? 0) + remaining;
    }
  }

  const kindOrder: Record<DoubaoWorkPackKind, number> = {
    plan: 0,
    gift: 1,
    other: 2,
  };
  const sortedPacks = [...packs].sort((left, right) => {
    const leftTime = left.expiresAt ? Date.parse(left.expiresAt) : Number.MAX_SAFE_INTEGER;
    const rightTime = right.expiresAt ? Date.parse(right.expiresAt) : Number.MAX_SAFE_INTEGER;
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    if (left.kind !== right.kind) {
      return kindOrder[left.kind] - kindOrder[right.kind];
    }
    return (right.remaining ?? 0) - (left.remaining ?? 0);
  });

  let limit: number | null = hasTotal ? roundPoints(sumTotal) : null;
  let used: number | null = hasUsed ? roundPoints(sumUsed) : null;
  let remaining: number | null = hasRemaining ? roundPoints(sumRemaining) : null;

  if (overviewTotalRemaining !== null) {
    remaining = roundPoints(overviewTotalRemaining);
  }
  if (remaining === null && limit !== null && used !== null) {
    remaining = roundPoints(Math.max(limit - used, 0));
  }
  if (limit === null && remaining !== null && used !== null) {
    limit = roundPoints(remaining + used);
  }
  if (limit !== null && remaining !== null) {
    // Keep limit / used / remaining internally consistent for the progress bar.
    used = roundPoints(Math.max(limit - remaining, 0));
  }
  if (limit === null && remaining === null) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "豆包工作额度接口未返回可用的点数数据。",
    );
  }

  const planRemaining =
    planSummaryRemaining !== null
      ? roundPoints(planSummaryRemaining)
      : hasPlanRemaining
        ? roundPoints(planRemainingSum)
        : null;
  const giftRemaining =
    giftSummaryRemaining !== null
      ? roundPoints(giftSummaryRemaining)
      : hasGiftRemaining
        ? roundPoints(giftRemainingSum)
        : null;

  const currentSubscription = asRecord(root.current_subscription);
  const subscriptionDisplay = asRecord(currentSubscription?.display);
  const primaryPlan = sortedPacks.find((pack) => pack.kind === "plan") ?? null;
  const planName =
    firstString(subscriptionDisplay?.short_name, subscriptionDisplay?.product_name) ??
    primaryPlan?.label ??
    null;
  const planProductName = firstString(subscriptionDisplay?.product_name);
  const planStartAt = parseTimestamp(currentSubscription?.start_time);
  const planExpiresAt =
    parseTimestamp(currentSubscription?.end_time) ?? primaryPlan?.expiresAt ?? null;

  const memberInfo = asRecord(root.member_info);
  let isPaidUser: boolean | null = null;
  if (currentSubscription) {
    isPaidUser = currentSubscription.is_gift === true ? false : true;
  } else if (typeof memberInfo?.hasActiveSubscription === "boolean") {
    isPaidUser = memberInfo.hasActiveSubscription ? null : false;
  }

  const observedAt = fetchedAt.toISOString();
  const confidence: QuotaConfidence =
    limit !== null && remaining !== null ? "exact" : "derived";

  const bucket: QuotaBucket = {
    key: "doubao-work:points",
    label: "豆包工作点数",
    category: "included_allowance",
    unit: "points",
    window: planExpiresAt
      ? { type: "fixed", start: planStartAt, end: planExpiresAt, resetAt: planExpiresAt }
      : { type: "none" },
    limit,
    used,
    remaining,
    source: "playwright",
    confidence,
    observedAt,
  };

  const warnings: string[] = [];
  if (packs.length === 0) {
    warnings.push("豆包工作额度接口未返回套餐/赠送明细，仅展示可用点数总数。");
  }
  if (!currentSubscription) {
    warnings.push("豆包工作额度接口未返回当前订阅信息。");
  }

  return {
    provider: "doubao-work",
    providerLabel: "豆包工作",
    fetchedAt: observedAt,
    account: { isPaidUser },
    bucket,
    planName,
    planProductName,
    planExpiresAt,
    planRemaining,
    giftRemaining,
    packs: sortedPacks,
    warnings,
    sourceNote: DOUBAO_WORK_SOURCE_NOTE,
  };
}
