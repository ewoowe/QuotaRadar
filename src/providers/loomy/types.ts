import type { ProviderSnapshotBase } from "../../core/types.js";

export interface LoomyUsageDay {
  date: string;
  points: number;
}

export interface LoomyPurposeBreakdown {
  purpose: string;
  label: string;
  points: number;
}

export interface LoomyConsumptionItem {
  id: string;
  kind: "chat" | "other";
  label: string;
  points: number;
  createdAt: string | null;
  breakdown: LoomyPurposeBreakdown[];
  consumeSource: string | null;
}

export interface LoomyCreditRecord {
  id: string;
  label: string;
  points: number;
  createdAt: string | null;
  source: string | null;
  sourceLabel: string | null;
}

export interface LoomySnapshot extends ProviderSnapshotBase {
  provider: "loomy";
  account: {
    isPaidUser: boolean | null;
    userId: string | null;
    nickname: string | null;
    maskedPhone: string | null;
  };
  permanentPoints: number | null;
  dailyPoints: number | null;
  dailyResetAt: string | null;
  dailyCheckIn: {
    status: string | null;
    amount: number | null;
    businessDate: string | null;
    resetsAt: string | null;
  } | null;
  usage: {
    timezone: string | null;
    today: string | null;
    todayPoints: number | null;
    yesterdayPoints: number | null;
    weekTotal: number | null;
    average: number | null;
    changePercent: number | null;
    days: LoomyUsageDay[];
  } | null;
  consumption: {
    chatCount: number | null;
    otherCount: number | null;
    byPurpose: LoomyPurposeBreakdown[];
    recent: LoomyConsumptionItem[];
  } | null;
  credits: {
    balance: number | null;
    dailyBalance: number | null;
    total: number | null;
    recent: LoomyCreditRecord[];
  } | null;
}
