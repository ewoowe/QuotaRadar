import type {
  LoomyConsumptionItem,
  LoomyCreditRecord,
  LoomyPurposeBreakdown,
  LoomySnapshot,
  LoomyUsageDay,
} from "../../core/types.js";
import {
  LOOMY_PROVIDER_LABEL,
  LOOMY_SOURCE_NOTE,
  loomyChatLabel,
  loomyConsumeSourceLabel,
  loomyCreditSourceLabel,
  loomyPurposeLabel,
} from "./constants.js";

export interface LoomyRawPayload {
  me: unknown;
  profile?: unknown;
  profileError?: string | null;
  summary: unknown;
  usage: unknown;
  chat?: unknown;
  chatError?: string | null;
  other?: unknown;
  otherError?: string | null;
  records?: unknown;
  recordsError?: string | null;
  warnings?: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isoFromUnix(value: unknown): string | null {
  const raw = finiteNumber(value);
  if (raw === null) {
    return null;
  }
  const ms = Math.abs(raw) >= 1e12 ? raw : raw * 1000;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isoFromString(value: unknown): string | null {
  const raw = nonEmptyString(value);
  if (!raw) {
    return null;
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseBreakdown(value: unknown): LoomyPurposeBreakdown[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const totals = new Map<string, number>();
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }
    const points = finiteNumber(entry.points);
    if (points === null || points < 0) {
      continue;
    }
    const purpose = nonEmptyString(entry.purpose) ?? "unknown";
    const label = loomyPurposeLabel(purpose);
    totals.set(label, (totals.get(label) ?? 0) + points);
  }
  return [...totals.entries()]
    .map(([label, points]) => ({ purpose: label, label, points }))
    .sort((a, b) => b.points - a.points);
}

function parseUsageDays(
  usage: Record<string, unknown>,
  warnings: string[],
): LoomyUsageDay[] {
  if (!Array.isArray(usage.days)) {
    throw new Error("Loomy 用量接口返回格式异常。");
  }
  const days: LoomyUsageDay[] = [];
  let skipped = 0;
  for (const entry of usage.days) {
    if (!isRecord(entry)) {
      skipped += 1;
      continue;
    }
    const date = nonEmptyString(entry.date);
    const points = finiteNumber(entry.points);
    if (!date || points === null || points < 0) {
      skipped += 1;
      continue;
    }
    days.push({ date, points });
  }
  if (skipped > 0) {
    warnings.push(`Loomy 用量接口有 ${skipped} 条记录格式异常，已忽略。`);
  }
  if (days.length === 0) {
    throw new Error("Loomy 用量接口未返回有效用量数据。");
  }
  return days;
}

function parseConsumptionItem(
  entry: unknown,
  kind: "chat" | "other",
  index: number,
): LoomyConsumptionItem | null {
  if (!isRecord(entry)) {
    return null;
  }
  const points = finiteNumber(entry.points);
  if (points === null || points < 0) {
    return null;
  }

  if (kind === "chat") {
    const chatId = nonEmptyString(entry.chatId);
    const chatTitle = nonEmptyString(entry.chatTitle);
    const breakdown = parseBreakdown(entry.breakdown);
    const rawBreakdown = Array.isArray(entry.breakdown) ? entry.breakdown : [];
    const normalizedBreakdown = rawBreakdown
      .filter(isRecord)
      .map((item) => {
        const itemPoints = finiteNumber(item.points);
        if (itemPoints === null || itemPoints < 0) {
          return null;
        }
        const label = loomyPurposeLabel(item.purpose);
        return { purpose: label, label, points: itemPoints };
      })
      .filter((item): item is LoomyPurposeBreakdown => item !== null);
    return {
      id: `chat:${chatId ?? index}`,
      kind: "chat",
      label: chatTitle ?? loomyChatLabel(chatId),
      points,
      createdAt: isoFromUnix(entry.lastCreatedAt ?? entry.createdAt),
      breakdown: breakdown.length > 0 ? breakdown : normalizedBreakdown,
      consumeSource: null,
    };
  }

  const recordKind = nonEmptyString(entry.recordKind);
  let label: string;
  if (recordKind === "source_reversal") {
    label = "兑换积分收回";
  } else if (recordKind === "adjustment") {
    label = "积分调整";
  } else {
    label = loomyPurposeLabel(entry.purpose);
  }
  const ledgerId = nonEmptyString(entry.ledgerId);
  return {
    id: `other:${ledgerId ?? index}`,
    kind: "other",
    label,
    points,
    createdAt: isoFromUnix(entry.createdAt),
    breakdown: [],
    consumeSource: loomyConsumeSourceLabel(entry.consumeSource),
  };
}

export function normalizeLoomySnapshot(
  payload: LoomyRawPayload,
  now: Date = new Date(),
): LoomySnapshot {
  const warnings: string[] = [];
  if (Array.isArray(payload.warnings)) {
    for (const warning of payload.warnings) {
      const text = nonEmptyString(warning);
      if (text) {
        warnings.push(text);
      }
    }
  }

  if (!isRecord(payload.me)) {
    throw new Error("Loomy 账号接口返回格式异常。");
  }
  const userId = nonEmptyString(payload.me.userId);
  if (!userId) {
    throw new Error("Loomy 账号接口未返回用户 ID。");
  }

  if (!isRecord(payload.summary)) {
    throw new Error("Loomy 积分汇总接口返回格式异常。");
  }
  const permanent = finiteNumber(payload.summary.permanent);
  const daily = finiteNumber(payload.summary.daily);
  if (permanent === null && daily === null) {
    throw new Error("Loomy 积分汇总接口未返回有效积分。");
  }
  if (permanent !== null && permanent < 0) {
    throw new Error("Loomy 积分汇总接口返回的长期积分为负数。");
  }
  if (daily !== null && daily < 0) {
    throw new Error("Loomy 积分汇总接口返回的今日积分为负数。");
  }

  let dailyCheckIn: LoomySnapshot["dailyCheckIn"] = null;
  if (isRecord(payload.summary.dailyCheckIn)) {
    const checkIn = payload.summary.dailyCheckIn;
    dailyCheckIn = {
      status: nonEmptyString(checkIn.status),
      amount: finiteNumber(checkIn.amount),
      businessDate: nonEmptyString(checkIn.businessDate),
      resetsAt: isoFromString(checkIn.resetsAt),
    };
  }
  const dailyResetAt = dailyCheckIn?.resetsAt ?? null;

  if (!isRecord(payload.usage)) {
    throw new Error("Loomy 用量接口返回格式异常。");
  }
  const days = parseUsageDays(payload.usage, warnings);
  const today = nonEmptyString(payload.usage.today);
  const daysSum = days.reduce((sum, day) => sum + day.points, 0);
  const weekTotal = finiteNumber(payload.usage.total) ?? daysSum;
  const todayFromDays =
    today !== null ? (days.find((day) => day.date === today)?.points ?? null) : null;
  const todayPoints =
    finiteNumber(payload.usage.current) ?? todayFromDays ?? days[days.length - 1]?.points ?? null;
  const yesterdayFromDays = days.length >= 2 ? days[days.length - 2]?.points ?? null : null;
  const yesterdayPoints =
    finiteNumber(payload.usage.yesterday) ?? yesterdayFromDays;
  const average =
    finiteNumber(payload.usage.average) ??
    (days.length > 0 ? Math.round((daysSum / days.length) * 100) / 100 : null);
  const changePercent =
    finiteNumber(payload.usage.changePercent) ??
    (yesterdayPoints !== null && yesterdayPoints > 0 && todayPoints !== null
      ? Math.round(((todayPoints - yesterdayPoints) / yesterdayPoints) * 10000) / 100
      : null);

  if (payload.profileError) {
    warnings.push(payload.profileError);
  }
  const profile = isRecord(payload.profile) ? payload.profile : null;
  const nickname = profile ? nonEmptyString(profile.nickname) : null;

  const chatAvailable = isRecord(payload.chat) && Array.isArray(payload.chat.list);
  const otherAvailable = isRecord(payload.other) && Array.isArray(payload.other.list);
  if (payload.chatError) {
    warnings.push(payload.chatError);
  }
  if (payload.otherError) {
    warnings.push(payload.otherError);
  }

  let consumption: LoomySnapshot["consumption"] = null;
  if (chatAvailable || otherAvailable) {
    const chat = chatAvailable
      ? (payload.chat as Record<string, unknown>)
      : null;
    const other = otherAvailable
      ? (payload.other as Record<string, unknown>)
      : null;
    const chatList = Array.isArray(chat?.list)
      ? (chat?.list as unknown[])
      : [];
    const otherList = Array.isArray(other?.list)
      ? (other?.list as unknown[])
      : [];

    const recentItems: Array<LoomyConsumptionItem & { sortMs: number }> = [];
    const purposeTotals = new Map<string, number>();
    const addPurpose = (label: string, points: number) => {
      if (points <= 0) {
        return;
      }
      purposeTotals.set(label, (purposeTotals.get(label) ?? 0) + points);
    };

    chatList.forEach((entry, index) => {
      const item = parseConsumptionItem(entry, "chat", index);
      if (!item) {
        return;
      }
      for (const part of item.breakdown) {
        addPurpose(part.label, part.points);
      }
      recentItems.push({
        ...item,
        sortMs: item.createdAt ? new Date(item.createdAt).getTime() : 0,
      });
    });
    otherList.forEach((entry, index) => {
      const item = parseConsumptionItem(entry, "other", index);
      if (!item) {
        return;
      }
      addPurpose(item.label, item.points);
      recentItems.push({
        ...item,
        sortMs: item.createdAt ? new Date(item.createdAt).getTime() : 0,
      });
    });

    recentItems.sort((a, b) => b.sortMs - a.sortMs);
    consumption = {
      chatCount: chat ? (finiteNumber(chat.total) ?? chatList.length) : null,
      otherCount: other ? (finiteNumber(other.total) ?? otherList.length) : null,
      byPurpose: [...purposeTotals.entries()]
        .map(([label, points]) => ({ purpose: label, label, points }))
        .sort((a, b) => b.points - a.points),
      recent: recentItems.slice(0, 12).map(({ sortMs: _sortMs, ...item }) => item),
    };
  }

  if (payload.recordsError) {
    warnings.push(payload.recordsError);
  }
  let credits: LoomySnapshot["credits"] = null;
  if (isRecord(payload.records) && Array.isArray(payload.records.list)) {
    const seen = new Set<string>();
    const recent: LoomyCreditRecord[] = [];
    (payload.records.list as unknown[]).forEach((entry, index) => {
      if (!isRecord(entry)) {
        return;
      }
      const points = finiteNumber(entry.points);
      if (points === null) {
        return;
      }
      const ledgerId = nonEmptyString(entry.ledgerId);
      if (ledgerId) {
        if (seen.has(ledgerId)) {
          return;
        }
        seen.add(ledgerId);
      }
      const source = nonEmptyString(entry.source);
      const sourceLabel = loomyCreditSourceLabel(source);
      recent.push({
        id: ledgerId ?? `credit-${index}`,
        label:
          nonEmptyString(entry.description) ??
          sourceLabel ??
          "积分入账",
        points,
        createdAt: isoFromUnix(entry.createdAt),
        source,
        sourceLabel,
      });
    });
    recent.sort((a, b) => {
      const aMs = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bMs = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bMs - aMs;
    });
    credits = {
      balance: finiteNumber(payload.records.balance),
      dailyBalance: finiteNumber(payload.records.dailyBalance),
      total: finiteNumber(payload.records.total),
      recent: recent.slice(0, 8),
    };
  }

  const remaining = (permanent ?? 0) + (daily ?? 0);
  const fetchedAt = now.toISOString();

  return {
    provider: "loomy",
    providerLabel: LOOMY_PROVIDER_LABEL,
    fetchedAt,
    account: {
      isPaidUser: null,
      userId,
      nickname,
      maskedPhone: nonEmptyString(payload.me.maskedPhone),
    },
    bucket: {
      key: "loomy:points",
      label: "Loomy 可用积分",
      category: "included_allowance",
      unit: "积分",
      window: dailyResetAt
        ? { type: "fixed", start: null, end: null, resetAt: dailyResetAt }
        : { type: "none" },
      limit: null,
      used: null,
      remaining,
      source: "playwright",
      confidence: "exact",
      observedAt: fetchedAt,
    },
    permanentPoints: permanent,
    dailyPoints: daily,
    dailyResetAt,
    dailyCheckIn,
    usage: {
      timezone: nonEmptyString(payload.usage.timezone),
      today,
      todayPoints,
      yesterdayPoints,
      weekTotal,
      average,
      changePercent,
      days,
    },
    consumption,
    credits,
    warnings,
    sourceNote: LOOMY_SOURCE_NOTE,
  };
}
