import { ProviderError } from "../../core/errors.js";
import type { QuotaBucket } from "../../core/types.js";
import type { DeepSeekBalanceInfo, DeepSeekSnapshot } from "./types.js";
import { DEEPSEEK_SOURCE_NOTE } from "./constants.js";

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : null;
}

function parseAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeDeepSeekBalance(
  raw: unknown,
  fetchedAt: Date = new Date(),
): DeepSeekSnapshot {
  const root = asRecord(raw);
  if (!root) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "DeepSeek 余额接口返回格式异常。");
  }
  if (typeof root.is_available !== "boolean") {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "DeepSeek 余额接口缺少 is_available 字段。");
  }
  if (!Array.isArray(root.balance_infos)) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "DeepSeek 余额接口缺少 balance_infos 字段。");
  }

  const balances: DeepSeekBalanceInfo[] = [];
  const seenCurrencies = new Set<string>();
  for (const item of root.balance_infos) {
    const record = asRecord(item);
    if (!record) {
      continue;
    }
    const currency =
      typeof record.currency === "string" ? record.currency.trim().toUpperCase() : "";
    const total = parseAmount(record.total_balance);
    if (currency === "" || total === null || seenCurrencies.has(currency)) {
      continue;
    }
    const granted = parseAmount(record.granted_balance) ?? 0;
    const toppedUp = parseAmount(record.topped_up_balance) ?? 0;
    seenCurrencies.add(currency);
    balances.push({
      currency,
      total: roundMoney(total),
      granted: roundMoney(granted),
      toppedUp: roundMoney(toppedUp),
    });
  }

  if (balances.length === 0) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "DeepSeek 余额接口没有返回有效的币种余额。",
    );
  }

  const primary = balances.find((item) => item.currency === "CNY") ?? balances[0]!;
  const observedAt = fetchedAt.toISOString();
  const isAvailable = root.is_available;

  const bucket: QuotaBucket = {
    key: "deepseek:balance",
    label: "DeepSeek 余额",
    category: "cash_balance",
    unit: primary.currency,
    window: { type: "none" },
    limit: null,
    used: null,
    remaining: primary.total,
    source: "official_api",
    confidence: "exact",
    observedAt,
  };

  const warnings: string[] = [];
  if (!isAvailable) {
    warnings.push("DeepSeek 账户余额不足或当前不可用于 API 调用。");
  }

  return {
    provider: "deepseek",
    providerLabel: "DeepSeek 开放平台",
    fetchedAt: observedAt,
    account: { isPaidUser: null },
    bucket,
    isAvailable,
    balances,
    primaryCurrency: primary.currency,
    warnings,
    sourceNote: DEEPSEEK_SOURCE_NOTE,
  };
}
