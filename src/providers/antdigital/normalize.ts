import { ProviderError } from "../../core/errors.js";
import type {
  AntDigitalPackage,
  AntDigitalSnapshot,
} from "../../core/types.js";
import type { AntDigitalRawPayload } from "./client.js";
import {
  ANTDIGITAL_PROVIDER_LABEL,
  ANTDIGITAL_SOURCE_NOTE,
} from "./constants.js";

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
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function normalizeDate(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) {
    return null;
  }
  return new Date(timestamp).toISOString();
}

function extractArray(value: unknown, keys: string[]): unknown[] | null {
  if (Array.isArray(value)) {
    return value;
  }
  if (!isRecord(value)) {
    return null;
  }
  for (const key of keys) {
    if (Array.isArray(value[key])) {
      return value[key] as unknown[];
    }
  }
  return null;
}

function packageFromOverviewItem(
  item: Record<string, unknown>,
  index: number,
): AntDigitalPackage {
  const total = readNumber(item, ["totalCredit", "total_credit"]);
  const remaining = readNumber(item, ["remainingCredit", "remaining_credit"]);
  const used =
    total !== null && remaining !== null
      ? Math.max(0, total - remaining)
      : null;
  return {
    id:
      readString(item, ["instanceUniqueId", "uniqueId", "packageCode"]) ??
      `active-package-${index + 1}`,
    label:
      readString(item, [
        "packageDisplayName",
        "packageName",
        "planDisplayName",
        "packageCode",
      ]) ?? `生效套餐 ${index + 1}`,
    packageCode: readString(item, ["packageCode", "packageName"]),
    sourceType: readString(item, ["sourceType"]),
    status: "ACTIVE",
    total,
    used,
    remaining,
    effectiveAt: normalizeDate(item.effectiveTime),
    expiresAt: normalizeDate(item.expireTime),
    expireDays: readNumber(item, ["expireDays", "expire_days"]),
    isCurrentDeducting: false,
  };
}

function normalizePackages(
  rawPackages: unknown,
  activePackages: Record<string, unknown>[],
  packagesError: string | null,
  warnings: string[],
): AntDigitalPackage[] {
  const list = extractArray(rawPackages, ["packages", "items", "packageList"]);
  const packages: AntDigitalPackage[] = [];
  const seen = new Set<string>();

  if (list) {
    for (const [index, item] of list.entries()) {
      if (!isRecord(item)) {
        continue;
      }
      const id =
        readString(item, [
          "instanceUniqueId",
          "uniqueId",
          "packageCode",
          "packageName",
        ]) ?? `package-${index + 1}`;
      if (seen.has(id)) {
        continue;
      }
      seen.add(id);

      const total = readNumber(item, [
        "totalCredit",
        "total_credit",
        "creditAmount",
      ]);
      const remaining = readNumber(item, ["remainingCredit", "remaining_credit"]);
      const used =
        readNumber(item, ["usedCredit", "used_credit"]) ??
        (total !== null && remaining !== null
          ? Math.max(0, total - remaining)
          : null);
      const label =
        readString(item, [
          "packageDisplayName",
          "packageName",
          "planDisplayName",
          "packageCode",
        ]) ?? `Token Plan 套餐 ${index + 1}`;
      const status = readString(item, ["status"]);

      packages.push({
        id,
        label,
        packageCode: readString(item, ["packageCode", "packageName"]),
        sourceType: readString(item, ["sourceType"]),
        status: status ? status.toUpperCase() : null,
        total,
        used,
        remaining,
        effectiveAt: normalizeDate(item.effectiveTime),
        expiresAt: normalizeDate(item.expireTime),
        expireDays: readNumber(item, ["expireDays", "expire_days"]),
        isCurrentDeducting: item.isCurrentDeducting === true,
      });
    }
  }

  if (packages.length === 0 && activePackages.length > 0) {
    for (const [index, item] of activePackages.entries()) {
      const fallback = packageFromOverviewItem(item, index);
      if (seen.has(fallback.id)) {
        continue;
      }
      seen.add(fallback.id);
      packages.push(fallback);
    }
    if (list) {
      warnings.push("套餐包明细接口未返回套餐，已改用额度概览中的生效套餐。");
    }
  }

  if (packagesError) {
    warnings.push(`套餐包明细暂不可用：${packagesError}`);
  }

  return packages;
}

export function normalizeAntDigitalSnapshot(
  raw: AntDigitalRawPayload,
  fetchedAt: Date,
  source: "web_session" | "playwright" = "web_session",
): AntDigitalSnapshot {
  const observedAt = fetchedAt.toISOString();
  const overview = isRecord(raw.overview) ? raw.overview : null;
  if (!overview) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "蚂蚁数科 Token Plan 额度接口返回格式异常。",
    );
  }

  const totalCredit = readNumber(overview, ["totalCredit", "total_credit"]);
  const remainingRaw = readNumber(overview, [
    "totalRemainingCredit",
    "total_remaining_credit",
  ]);
  const consumedRaw = readNumber(overview, [
    "totalConsumedCredit",
    "total_consumed_credit",
  ]);
  if (totalCredit === null && remainingRaw === null && consumedRaw === null) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "蚂蚁数科 Token Plan 额度接口未返回可用 Credits 数据。",
    );
  }

  const totalRemainingCredit =
    remainingRaw ??
    (totalCredit !== null && consumedRaw !== null
      ? Math.max(0, totalCredit - consumedRaw)
      : 0);
  const totalConsumedCredit =
    consumedRaw ??
    (totalCredit !== null && remainingRaw !== null
      ? Math.max(0, totalCredit - remainingRaw)
      : null);
  const monthlyConsumedCredit = readNumber(overview, [
    "monthlyConsumedCredit",
    "monthly_consumed_credit",
  ]);
  const activePackages = (extractArray(overview.activePackages, []) ?? []).filter(
    (item): item is Record<string, unknown> => isRecord(item),
  );
  const warnings: string[] = [];
  const packages = normalizePackages(
    raw.packages,
    activePackages,
    raw.packagesError,
    warnings,
  );

  const userInfo = isRecord(raw.userInfo) ? raw.userInfo : {};
  const userId = readString(userInfo, ["userId", "id", "uid"]);
  const tenantId =
    readString(userInfo, ["tenantId", "tenant_id"]) ?? userId;
  const displayName = readString(userInfo, [
    "name",
    "nickname",
    "displayName",
    "loginName",
    "userName",
    "email",
  ]);

  const activePackageCount = Array.isArray(overview.activePackages)
    ? activePackages.length
    : packages.filter((item) => item.status === "ACTIVE").length;
  const isPaidUser =
    packages.length === 0
      ? null
      : packages.some(
          (item) =>
            item.sourceType !== "FREE_TRIAL" &&
            item.sourceType !== "GIFT" &&
            (item.total ?? 0) > 0,
        );

  return {
    provider: "antdigital",
    providerLabel: ANTDIGITAL_PROVIDER_LABEL,
    fetchedAt: observedAt,
    account: {
      isPaidUser,
      userId,
      tenantId,
      displayName,
    },
    bucket: {
      key: "antdigital:credits",
      label: "蚂蚁数科可用 Credits",
      category: "included_allowance",
      unit: "Credits",
      window: { type: "none" },
      limit: totalCredit,
      used: totalConsumedCredit,
      remaining: totalRemainingCredit,
      source,
      confidence: "exact",
      observedAt,
    },
    totalCredit,
    totalRemainingCredit,
    totalConsumedCredit,
    monthlyConsumedCredit,
    activePackageCount,
    nearestExpireDays: readNumber(overview, [
      "nearestExpireDays",
      "nearest_expire_days",
    ]),
    nearestExpirePackageName: readString(overview, [
      "nearestExpirePackageName",
      "nearest_expire_package_name",
    ]),
    packages,
    warnings,
    sourceNote: ANTDIGITAL_SOURCE_NOTE,
  };
}
