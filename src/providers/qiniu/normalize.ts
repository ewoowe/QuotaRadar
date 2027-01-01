import { ProviderError } from "../../core/errors.js";
import type {
  QiniuMonthOverviewItem,
  QiniuRespack,
  QiniuSnapshot,
} from "../../core/types.js";
import type { QiniuRawPayload } from "./client.js";
import {
  QINIU_PROVIDER_LABEL,
  QINIU_SOURCE_NOTE,
} from "./constants.js";

const STATUS_LABELS: Record<string, string> = {
  UNUSED: "未开始",
  IN_USE: "使用中",
  EXHAUSTED: "已用完",
  EXPIRED: "已过期",
};

const NUMERIC_STATUS: Record<number, string> = {
  1: "UNUSED",
  2: "IN_USE",
  3: "EXHAUSTED",
  4: "EXPIRED",
};

const STATUS_ALIASES: Record<string, string> = {
  RESPACK_STATUS_UNUSED: "UNUSED",
  RESPACK_STATUS_IN_USE: "IN_USE",
  RESPACK_STATUS_EXHAUSTED: "EXHAUSTED",
  RESPACK_STATUS_EXPIRED: "EXPIRED",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(
  record: Record<string, unknown>,
  keys: string[],
): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return null;
}

function readNumber(
  record: Record<string, unknown>,
  keys: string[],
): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value.trim().replace(/,/g, ""));
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function normalizeTimestamp(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1_000_000_000_000 ? value * 1_000 : value;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (typeof value === "string" && value.trim() !== "") {
    const trimmed = value.trim();
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric) && numeric > 0) {
      const ms = numeric < 1_000_000_000_000 ? numeric * 1_000 : numeric;
      const date = new Date(ms);
      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }
  return null;
}

function extractRecords(value: unknown): unknown[] | null {
  if (Array.isArray(value)) {
    return value;
  }
  if (!isRecord(value)) {
    return null;
  }
  for (const key of ["records", "list", "items", "data"]) {
    if (Array.isArray(value[key])) {
      return value[key] as unknown[];
    }
  }
  return null;
}

function readTotal(value: unknown): number | null {
  if (!isRecord(value)) {
    return null;
  }
  return readNumber(value, ["total", "totalCount", "total_count"]);
}

function readLoaded(value: unknown, fallback: number): number {
  if (!isRecord(value)) {
    return fallback;
  }
  const loaded = readNumber(value, ["loaded"]);
  return loaded === null ? fallback : loaded;
}

function normalizeStatus(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return NUMERIC_STATUS[raw] ?? String(raw);
  }
  if (typeof raw === "string" && raw.trim() !== "") {
    const text = raw.trim();
    const upper = text.toUpperCase();
    if (STATUS_ALIASES[upper]) {
      return STATUS_ALIASES[upper];
    }
    if (STATUS_LABELS[upper]) {
      return upper;
    }
    const numeric = Number(text);
    if (Number.isFinite(numeric) && NUMERIC_STATUS[numeric]) {
      return NUMERIC_STATUS[numeric];
    }
    return upper;
  }
  return "UNKNOWN";
}

function normalizePack(
  item: Record<string, unknown>,
  index: number,
): QiniuRespack {
  const status = normalizeStatus(item.status);
  const total = readNumber(item, ["total_amount", "totalAmount", "total"]);
  const used = readNumber(item, ["used_amount", "usedAmount", "used"]);
  const remaining =
    readNumber(item, ["remaining_amount", "remainingAmount", "remaining"]) ??
    (total !== null && used !== null ? Math.max(0, total - used) : null);
  const quantity = readNumber(item, ["quantity"]) ?? 1;
  const itemName = readString(item, ["item_name", "itemName"]);
  const itemCode = readString(item, ["item_code", "itemCode"]);
  const label =
    readString(item, ["respack_name", "respackName", "item_name"]) ??
    itemCode ??
    `资源包 ${index + 1}`;
  const orderHash = readString(item, ["order_hash", "orderHash", "po_id"]);
  const id =
    readString(item, ["unique_key", "uniqueKey"]) ??
    `${orderHash ?? "qiniu"}:${itemCode ?? "item"}:${readString(item, ["po_id"]) ?? index + 1}`;

  return {
    id,
    label,
    quantity: quantity > 0 ? Math.floor(quantity) : 1,
    itemName,
    itemCode,
    zoneName: readString(item, ["zone_name", "zoneName", "zone"]),
    availableTime: readString(item, ["available_time", "availableTime"]),
    policy: readString(item, ["policy", "carry_over_policy"]),
    status,
    statusLabel: STATUS_LABELS[status] ?? status ?? "状态未知",
    unit: readString(item, ["respack_unit", "item_unit", "unit"]) ?? "",
    total,
    used,
    remaining,
    validFrom: normalizeTimestamp(item.expiration_start ?? item.expirationStart),
    expiresAt: normalizeTimestamp(item.expiration_end ?? item.expirationEnd),
    orderHash,
    updatedAt: normalizeTimestamp(item.update_time ?? item.updateTime),
  };
}

function normalizeMonthItem(
  item: Record<string, unknown>,
  index: number,
): QiniuMonthOverviewItem {
  const itemName =
    readString(item, ["item_name", "itemName", "item_code"]) ?? `资源项 ${index + 1}`;
  const zoneName = readString(item, ["zone_name", "zoneName", "zone"]);
  const availableTime = readString(item, ["available_time", "availableTime"]);
  const id =
    readString(item, ["unique_key", "uniqueKey"]) ??
    `${readString(item, ["item_code"]) ?? itemName}:${zoneName ?? ""}:${availableTime ?? ""}:${index + 1}`;
  return {
    id,
    itemName,
    zoneName,
    availableTime,
    unit: readString(item, ["respack_unit", "item_unit", "unit"]) ?? "",
    totalSurplus: readNumber(item, ["total_surplus", "totalSurplus"]),
    monthUsed: readNumber(item, ["month_used", "monthUsed"]),
    monthRemain: readNumber(item, ["month_remain", "monthRemain"]),
  };
}

function sumUnit(
  packs: QiniuRespack[],
  unit: string,
): { limit: number; used: number; remaining: number } {
  let limit = 0;
  let used = 0;
  let remaining = 0;
  for (const pack of packs) {
    if ((pack.unit || "资源包") !== unit) {
      continue;
    }
    limit += pack.total ?? 0;
    used += pack.used ?? 0;
    remaining += pack.remaining ?? Math.max(0, (pack.total ?? 0) - (pack.used ?? 0));
  }
  return { limit, used, remaining };
}

export function normalizeQiniuSnapshot(
  raw: QiniuRawPayload,
  fetchedAt: Date,
  source: "web_session" | "playwright" = "web_session",
): QiniuSnapshot {
  const observedAt = fetchedAt.toISOString();
  const rawList = raw.respackList;
  const rawRecords = extractRecords(rawList);
  if (!rawRecords) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "七牛云资源包列表接口返回格式异常，未能读取资源包列表。",
    );
  }

  const packs: QiniuRespack[] = [];
  const seen = new Set<string>();
  for (const [index, item] of rawRecords.entries()) {
    if (!isRecord(item)) {
      continue;
    }
    const pack = normalizePack(item, index);
    let id = pack.id;
    let suffix = 1;
    while (seen.has(id)) {
      suffix += 1;
      id = `${pack.id}#${suffix}`;
    }
    seen.add(id);
    packs.push({ ...pack, id });
  }

  const warnings: string[] = [];
  const totalFromApi = readTotal(rawList);
  const loaded = readLoaded(rawList, rawRecords.length);
  if (totalFromApi !== null && totalFromApi > loaded) {
    warnings.push(
      `七牛云资源包共 ${totalFromApi} 个，当前已加载前 ${loaded} 个，其余资源包请在控制台查看。`,
    );
  }

  const monthOverview: QiniuMonthOverviewItem[] = [];
  if (raw.monthOverviewError) {
    warnings.push(`当月资源包用量暂不可用：${raw.monthOverviewError}`);
  } else if (raw.monthOverview !== null && raw.monthOverview !== undefined) {
    const monthRecords = extractRecords(raw.monthOverview);
    if (!monthRecords) {
      warnings.push("七牛云当月资源包用量接口返回格式异常，已跳过当月用量卡片。");
    } else {
      const seenMonth = new Set<string>();
      for (const [index, item] of monthRecords.entries()) {
        if (!isRecord(item)) {
          continue;
        }
        const monthItem = normalizeMonthItem(item, index);
        let id = monthItem.id;
        let suffix = 1;
        while (seenMonth.has(id)) {
          suffix += 1;
          id = `${monthItem.id}#${suffix}`;
        }
        seenMonth.add(id);
        monthOverview.push({ ...monthItem, id });
      }
    }
  }

  const active = packs.filter(
    (pack) => pack.status === "IN_USE" || pack.status === "UNUSED",
  );
  const inUse = packs.filter((pack) => pack.status === "IN_USE");
  const unitCandidates = active.length > 0 ? active : packs;
  const unitCounts = new Map<string, number>();
  for (const pack of unitCandidates) {
    const unit = pack.unit || "资源包";
    unitCounts.set(unit, (unitCounts.get(unit) ?? 0) + 1);
  }
  let primaryUnit = "资源包";
  let bestCount = -1;
  for (const [unit, count] of unitCounts) {
    const stats = sumUnit(active.length > 0 ? active : packs, unit);
    const score = count * 1_000_000_000 + stats.remaining;
    if (score > bestCount) {
      bestCount = score;
      primaryUnit = unit;
    }
  }
  if (active.length === 0 && packs.length > 0) {
    primaryUnit = packs[0]?.unit || "资源包";
  }
  const stats = sumUnit(active.length > 0 ? active : packs, primaryUnit);
  if (active.length === 0 && packs.length === 0) {
    primaryUnit = monthOverview[0]?.unit || "资源包";
  }

  const distinctUnits = [...new Set(active.map((pack) => pack.unit || "资源包"))];
  if (distinctUnits.length > 1) {
    warnings.push(
      `有效资源包包含多种计量单位（${distinctUnits.join("、")}），主卡片按「${primaryUnit}」汇总，其余单位请查看资源包明细。`,
    );
  }

  const nowMs = fetchedAt.getTime();
  const soonMs = 30 * 24 * 60 * 60 * 1_000;
  const expiringSoonPacks = active.filter((pack) => {
    if (!pack.expiresAt) {
      return false;
    }
    const expires = Date.parse(pack.expiresAt);
    return !Number.isNaN(expires) && expires >= nowMs && expires - nowMs <= soonMs;
  }).length;

  const isPaidUser =
    packs.length === 0
      ? null
      : packs.some((pack) => (pack.total ?? 0) > 0);

  return {
    provider: "qiniu",
    providerLabel: QINIU_PROVIDER_LABEL,
    fetchedAt: observedAt,
    account: {
      isPaidUser,
      userId: null,
      displayName: null,
    },
    bucket: {
      key: `qiniu:respack:${primaryUnit}`,
      label: `七牛云${primaryUnit}资源包可用余量`,
      category: "included_allowance",
      unit: primaryUnit,
      window: { type: "none" },
      limit: stats.limit,
      used: stats.used,
      remaining: stats.remaining,
      source,
      confidence: "exact",
      observedAt,
    },
    totalPacks: packs.length,
    activePacks: active.length,
    inUsePacks: inUse.length,
    expiringSoonPacks,
    primaryUnit,
    packs,
    monthOverview,
    warnings,
    sourceNote: QINIU_SOURCE_NOTE,
  };
}
