import type { QuotaBucket, QuotaConfidence } from "../../core/types.js";
import type {
  CreditBatch,
  CreditBatchKind,
  CreditGroupSummary,
  ExpirySummary,
  WorkBuddySnapshot,
} from "./types.js";
import { WORKBUDDY_SOURCE_NOTE } from "./constants.js";

export type RawRecord = Record<string, unknown>;

export interface WorkBuddyNormalizeInput {
  summary: RawRecord;
  freeAccounts: RawRecord[];
  paidAccounts: RawRecord[];
  fetchedAt: Date;
  warnings: string[];
}

function isRecord(value: unknown): value is RawRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asRecord(value: unknown): RawRecord | null {
  return isRecord(value) ? value : null;
}

export function asRecordArray(value: unknown): RawRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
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

function firstText(...values: unknown[]): string | null {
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

/**
 * WorkBuddy returns local Beijing time strings without an offset, e.g.
 * "2026-12-17 10:12:21". Treat offset-less values as Asia/Shanghai (+08:00).
 */
export function parseWorkBuddyDate(value: unknown): string | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) {
      return null;
    }
    const millis = value < 1_000_000_000_000 ? value * 1_000 : value;
    const date = new Date(millis);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }

  if (/^\d+$/.test(trimmed)) {
    const numeric = Number(trimmed);
    return parseWorkBuddyDate(numeric);
  }

  let candidate = trimmed.replace(/\//g, "-");

  if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    candidate = `${candidate}T00:00:00+08:00`;
  } else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(candidate)) {
    candidate = `${candidate.replace(" ", "T")}+08:00`;
  } else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(candidate)) {
    candidate = `${candidate.replace(" ", "T")}:00+08:00`;
  }

  const millis = Date.parse(candidate);
  return Number.isNaN(millis) ? null : new Date(millis).toISOString();
}

function firstDate(...values: unknown[]): string | null {
  for (const value of values) {
    const parsed = parseWorkBuddyDate(value);
    if (parsed !== null) {
      return parsed;
    }
  }
  return null;
}

function extractGrantReason(account: RawRecord): string | null {
  const attributes = account.AccountAttributes;

  if (Array.isArray(attributes)) {
    for (const entry of attributes) {
      const record = asRecord(entry);
      if (record && record.Key === "grantReason") {
        const reason = firstText(record.Value);
        if (reason) {
          return reason;
        }
      }
    }
  } else {
    const record = asRecord(attributes);
    if (record) {
      const reason = firstText(record.grantReason);
      if (reason) {
        return reason;
      }
    }
  }

  return firstText(account.GrantReason, account.grantReason, account.PackageName);
}

function sumOrNull(values: ReadonlyArray<number | null>): number | null {
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) {
    return null;
  }
  return roundCredits(present.reduce((total, value) => total + value, 0));
}

function buildBatches(
  accounts: ReadonlyArray<RawRecord>,
  kind: CreditBatchKind,
  nowMs: number,
): CreditBatch[] {
  const batches: CreditBatch[] = [];

  accounts.forEach((account, index) => {
    const remaining = firstNumber(
      account.CycleCapacityRemainPrecise,
      account.CycleCapacityRemain,
      account.SlicePeriodCapacityRemainPrecise,
      account.SlicePeriodCapacityRemain,
      account.CapacityRemainPrecise,
      account.CapacityRemain,
      account.Remain,
    );

    if (remaining === null || remaining <= 0.0001) {
      return;
    }

    // ExpiredTime is intentionally ignored: it is only populated after a batch
    // is used up and therefore does not describe when remaining credits expire.
    const expiresAt = firstDate(account.CycleEndTime, account.DeductionEndTime);
    if (expiresAt !== null && Date.parse(expiresAt) <= nowMs) {
      return;
    }

    const total = firstNumber(
      account.CycleCapacitySizePrecise,
      account.CycleCapacitySize,
      account.SlicePeriodCapacitySizePrecise,
      account.SlicePeriodCapacitySize,
      account.CapacitySizePrecise,
      account.CapacitySize,
      account.Size,
    );
    const packageCode = firstText(account.PackageCode, account.SubscriptionPackageCode);
    const label = extractGrantReason(account) ?? (kind === "free" ? "赠送积分" : "加量包");
    const status = firstNumber(account.Status);

    batches.push({
      id: `${kind}:${packageCode ?? "unknown"}:${expiresAt ?? "no-expiry"}:${index}`,
      packageCode,
      kind,
      label,
      total: total === null ? null : roundCredits(total),
      remaining: roundCredits(remaining),
      expiresAt,
      status,
    });
  });

  return batches;
}

function batchSignature(batch: CreditBatch): string {
  return [
    batch.packageCode ?? "",
    batch.expiresAt ?? "",
    batch.total ?? "",
    batch.remaining,
    batch.label,
  ].join("|");
}

function dedupeBatches(batches: ReadonlyArray<CreditBatch>): CreditBatch[] {
  const seen = new Set<string>();
  const result: CreditBatch[] = [];

  for (const batch of batches) {
    const signature = batchSignature(batch);
    if (seen.has(signature)) {
      continue;
    }
    seen.add(signature);
    result.push(batch);
  }

  return result;
}

function sortBatches(batches: CreditBatch[]): CreditBatch[] {
  return [...batches].sort((left, right) => {
    if (left.expiresAt === null && right.expiresAt === null) {
      return 0;
    }
    if (left.expiresAt === null) {
      return 1;
    }
    if (right.expiresAt === null) {
      return -1;
    }
    return Date.parse(left.expiresAt) - Date.parse(right.expiresAt);
  });
}

function summarizeGroup(batches: ReadonlyArray<CreditBatch>): CreditGroupSummary | null {
  if (batches.length === 0) {
    return null;
  }

  const totals = batches.map((batch) => batch.total);
  const remaining = batches.reduce((total, batch) => total + batch.remaining, 0);

  return {
    total: totals.every((value): value is number => value !== null)
      ? roundCredits(totals.reduce((total, value) => total + value, 0))
      : null,
    remaining: roundCredits(remaining),
    batchCount: batches.length,
  };
}

function summarizeCreditGroups(
  groups: ReadonlyArray<RawRecord>,
  matches: (kind: string | null) => boolean,
): CreditGroupSummary | null {
  const selected = groups.filter((group) =>
    matches(typeof group.Kind === "string" ? group.Kind : null),
  );
  if (selected.length === 0) {
    return null;
  }

  const total = sumOrNull(
    selected.map((group) =>
      firstNumber(group.CycleTotalCapacity, group.CycleTotalCapacityPrecise),
    ),
  );
  const remaining = sumOrNull(
    selected.map((group) =>
      firstNumber(group.CycleRemainCapacity, group.CycleRemainCapacityPrecise),
    ),
  );
  const batchCount = selected.reduce(
    (sum, group) => sum + (firstNumber(group.TotalCount, group.Count) ?? 0),
    0,
  );

  if (remaining === null) {
    return null;
  }
  if ((total === null || total === 0) && remaining === 0 && batchCount === 0) {
    return null;
  }

  return { total, remaining, batchCount };
}

function buildBucket(
  total: number | null,
  remaining: number | null,
  confidence: QuotaConfidence,
  observedAt: string,
): QuotaBucket {
  const used =
    total !== null && remaining !== null
      ? roundCredits(Math.max(total - remaining, 0))
      : null;

  return {
    key: "workbuddy:credits",
    label: "WorkBuddy 积分",
    category: "included_allowance",
    unit: "credits",
    window: { type: "none" },
    limit: total,
    used,
    remaining,
    source: "web_session",
    confidence,
    observedAt,
  };
}

export function normalizeWorkBuddySnapshot(
  input: WorkBuddyNormalizeInput,
): WorkBuddySnapshot {
  const nowMs = input.fetchedAt.getTime();
  const observedAt = input.fetchedAt.toISOString();
  const summary = input.summary;
  const summaryPackages = asRecordArray(summary.Packages);

  const summaryTotal = sumOrNull(
    summaryPackages.map((item) =>
      firstNumber(
        item.CycleTotalCapacity,
        item.CycleCapacitySizePrecise,
        item.CycleCapacitySize,
        item.TotalCredits,
        item.TotalCapacity,
      ),
    ),
  );
  const summaryRemaining = sumOrNull(
    summaryPackages.map((item) =>
      firstNumber(
        item.CycleRemainCapacity,
        item.CycleCapacityRemainPrecise,
        item.CycleCapacityRemain,
        item.RemainCredits,
        item.RemainCapacity,
      ),
    ),
  );

  const rawFreeBatches = sortBatches(buildBatches(input.freeAccounts, "free", nowMs));
  const rawPaidBatches = sortBatches(buildBatches(input.paidAccounts, "paid", nowMs));

  // Both package endpoints receive the same PackageCodes, so subscription
  // packages can be returned twice. Keep the free copy when signatures match
  // so a base-plan batch is not relabelled as a paid add-on.
  const freeBatches = dedupeBatches(rawFreeBatches);
  const freeSignatures = new Set(freeBatches.map(batchSignature));
  const paidBatches = dedupeBatches(rawPaidBatches).filter(
    (batch) => !freeSignatures.has(batchSignature(batch)),
  );
  const activeBatches = sortBatches([...freeBatches, ...paidBatches]);

  const accountTotal = sumOrNull(activeBatches.map((batch) => batch.total));
  const accountRemaining =
    activeBatches.length > 0
      ? roundCredits(activeBatches.reduce((total, batch) => total + batch.remaining, 0))
      : null;

  let total = summaryTotal;
  let remaining = summaryRemaining;

  if (total === null) {
    total = accountTotal;
  }
  if (remaining === null) {
    remaining =
      accountRemaining ??
      firstNumber(summary.TotalCredits, summary.RemainCredits, summary.RemainingCredits);
  }

  const confidence: QuotaConfidence =
    summaryTotal !== null && summaryRemaining !== null ? "exact" : "derived";

  // Prefer the summary's authoritative CreditGroups (plan_base / plan_bonus /
  // benefit / addon / model_exclusive) for the breakdown totals, so they always
  // reconcile with the headline total. Batch-derived groups are the fallback.
  const creditGroups = asRecordArray(summary.CreditGroups);
  const freeGroup =
    creditGroups.length > 0
      ? summarizeCreditGroups(creditGroups, (kind) => kind !== "addon")
      : summarizeGroup(freeBatches);
  const paidGroup =
    creditGroups.length > 0
      ? summarizeCreditGroups(creditGroups, (kind) => kind === "addon")
      : summarizeGroup(paidBatches);

  const nextBatch = activeBatches.find((batch) => batch.expiresAt !== null) ?? null;
  const expiry: ExpirySummary = {
    nextExpiresAt: nextBatch?.expiresAt ?? null,
    nextRemaining: nextBatch?.remaining ?? null,
    nextLabel: nextBatch?.label ?? null,
    activeBatchCount: activeBatches.length,
    activeRemaining: roundCredits(
      activeBatches.reduce((sum, batch) => sum + batch.remaining, 0),
    ),
    batches: activeBatches,
  };

  const isPaidUserRaw = summary.IsPaidUser;

  return {
    provider: "workbuddy",
    providerLabel: "腾讯 WorkBuddy",
    fetchedAt: observedAt,
    account: {
      isPaidUser: typeof isPaidUserRaw === "boolean" ? isPaidUserRaw : null,
    },
    bucket: buildBucket(total, remaining, confidence, observedAt),
    breakdown: {
      free: freeGroup,
      paid: paidGroup,
    },
    expiry,
    warnings: [...new Set(input.warnings)],
    sourceNote: WORKBUDDY_SOURCE_NOTE,
  };
}
