import { ProviderError } from "../../core/errors.js";
import type { QuotaBucket, QuotaWindow } from "../../core/types.js";
import type {
  QoderPack,
  QoderQuotaSummary,
  QoderSnapshot,
} from "./types.js";
import { QODER_PACK_SOURCE_LABELS, QODER_SOURCE_NOTE } from "./constants.js";

type RawRecord = Record<string, unknown>;

const FAR_FUTURE_MS = 253_402_214_400_000; // 9999-12-31T00:00:00.000Z sentinel

const PLAN_LABELS: Readonly<Record<string, string>> = {
  free: "Free",
  lite: "Lite",
  pro: "Pro",
  pro_trial: "Pro 试用",
  pro_plus: "Pro+",
  ultra: "Ultra",
  team: "Team",
  enterprise: "Enterprise",
};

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
  }
  return null;
}

function roundCredits(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseTimestamp(value: unknown): string | null {
  const numeric = firstNumber(value);
  if (numeric !== null && numeric > 0 && numeric < FAR_FUTURE_MS) {
    const ms = numeric < 1e12 ? numeric * 1000 : numeric;
    return new Date(ms).toISOString();
  }
  const text = firstString(value);
  if (!text) {
    return null;
  }
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

function readSummary(quota: unknown): QoderQuotaSummary | null {
  const root = asRecord(quota);
  const summary = asRecord(root?.quota_summary) ?? root;
  if (!summary) {
    return null;
  }
  const total = firstNumber(summary.limit_value);
  const used = firstNumber(summary.used_value);
  const rawRemaining = firstNumber(summary.remaining_value);
  if (total === null && used === null && rawRemaining === null) {
    return null;
  }
  const remaining =
    rawRemaining !== null
      ? Math.max(0, rawRemaining)
      : total !== null && used !== null
        ? Math.max(0, total - used)
        : null;
  return {
    total: total === null ? null : Math.max(0, total),
    used: used === null ? null : Math.max(0, used),
    remaining,
  };
}

function combineSummaries(summaries: Array<QoderQuotaSummary | null>): QoderQuotaSummary | null {
  const present = summaries.filter((item): item is QoderQuotaSummary => item !== null);
  if (present.length === 0) {
    return null;
  }
  const sum = (key: keyof QoderQuotaSummary): number | null => {
    const values = present.map((item) => item[key]);
    return values.some((value) => value !== null)
      ? roundCredits(values.reduce<number>((acc, value) => acc + (value ?? 0), 0))
      : null;
  };
  return { total: sum("total"), used: sum("used"), remaining: sum("remaining") };
}

function readDisplayLabel(value: unknown): string | null {
  const labels = asRecordArray(value);
  for (const label of labels) {
    const translations = asRecord(label.value_i18n);
    const text = firstString(
      translations?.["zh-CN"],
      translations?.zh,
      translations?.en,
      label.value,
    );
    if (text) {
      return text;
    }
  }
  return null;
}

function readPacks(quota: unknown, prefix: string): QoderPack[] {
  const root = asRecord(quota);
  return asRecordArray(root?.quota_detail).map((item, index) => {
    const source = firstString(item.source);
    const label =
      (source ? QODER_PACK_SOURCE_LABELS[source] : null) ??
      readDisplayLabel(item.display_labels) ??
      firstString(item.name, item.title) ??
      "资源包";
    return {
      id: firstString(item.id, item.grant_id) ?? `${prefix}-${index}`,
      label,
      source,
      total: firstNumber(item.limit_value, item.total_value),
      remaining: firstNumber(item.remaining_value),
      expiresAt: parseTimestamp(item.expires_at),
      status: firstString(item.status),
    };
  });
}

export interface QoderIngestPayload {
  usage?: unknown;
  userPlan?: unknown;
  userPlanError?: unknown;
}

export function normalizeQoderSnapshot(
  payload: unknown,
  fetchedAt: Date = new Date(),
): QoderSnapshot {
  const body = asRecord(payload);
  const usage = asRecord(body?.usage);
  if (!usage) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "Qoder CN 用量接口返回格式异常。");
  }

  const planQuota = readSummary(usage.plan_quota);
  const resourceQuota = readSummary(usage.resource_package_quota);
  const dedicatedQuota = readSummary(usage.dedicated_resource_package_quota);
  const totalQuota =
    readSummary(usage.total_quota) ??
    combineSummaries([planQuota, resourceQuota, dedicatedQuota]);

  const userPlan = asRecord(body?.userPlan);
  const tier = firstString(userPlan?.plan_tier, usage.plan_tier)?.toLowerCase() ?? null;
  const planName = tier ? (PLAN_LABELS[tier] ?? tier) : null;
  const nextRefreshAt = parseTimestamp(userPlan?.next_refresh_date);
  const isPaidUser =
    tier && !["free", "lite", "pro_trial", "no_login", "unknown"].includes(tier)
      ? true
      : tier === "free" || tier === "lite"
        ? false
        : null;

  const warnings: string[] = [];
  if (typeof body?.userPlanError === "string" && body.userPlanError) {
    warnings.push(body.userPlanError);
    warnings.push("套餐名称与下次刷新日期暂不可用，不影响 Credits 余额展示。");
  }
  if (!totalQuota) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "Qoder CN 用量接口未返回有效额度数据。");
  }

  const window: QuotaWindow = nextRefreshAt
    ? { type: "fixed", start: null, end: null, resetAt: nextRefreshAt }
    : { type: "none" };
  const bucket: QuotaBucket = {
    key: "qoder:credits",
    label: "Qoder Credits",
    category: "included_allowance",
    unit: firstString(
      asRecord(asRecord(usage.total_quota)?.quota_summary)?.unit,
      asRecord(asRecord(usage.plan_quota)?.quota_summary)?.unit,
      "credits",
    ) ?? "credits",
    window,
    limit: totalQuota.total,
    used: totalQuota.used,
    remaining: totalQuota.remaining,
    source: "playwright",
    confidence: totalQuota.total !== null && totalQuota.used !== null ? "exact" : "derived",
    observedAt: fetchedAt.toISOString(),
  };

  const packs = [
    ...readPacks(usage.resource_package_quota, "resource"),
    ...readPacks(usage.dedicated_resource_package_quota, "dedicated"),
  ];

  return {
    provider: "qoder",
    providerLabel: "Qoder CN",
    fetchedAt: fetchedAt.toISOString(),
    account: { isPaidUser },
    bucket,
    planName,
    nextRefreshAt,
    planQuota,
    resourceQuota,
    dedicatedQuota,
    packs,
    warnings,
    sourceNote: QODER_SOURCE_NOTE,
  };
}
