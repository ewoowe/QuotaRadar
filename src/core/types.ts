export type QuotaSource =
  | "official_api"
  | "oauth"
  | "local_agent"
  | "web_session"
  | "browser_extension"
  | "playwright"
  | "manual"
  | "estimated";

export type QuotaConfidence = "exact" | "derived" | "estimated" | "stale";

export type QuotaCategory =
  | "cash_balance"
  | "included_allowance"
  | "metered_spend"
  | "rate_limit";

export type QuotaWindow =
  | { type: "none" }
  | {
      type: "fixed";
      start: string | null;
      end: string | null;
      resetAt: string | null;
    }
  | { type: "rolling"; duration: string; resetAt: string | null };

export interface QuotaBucket {
  key: string;
  label: string;
  category: QuotaCategory;
  unit: string;
  window: QuotaWindow;
  limit: number | null;
  used: number | null;
  remaining: number | null;
  source: QuotaSource;
  confidence: QuotaConfidence;
  observedAt: string;
}

export type CreditBatchKind = "free" | "paid";

export interface CreditBatch {
  id: string;
  packageCode: string | null;
  kind: CreditBatchKind;
  label: string;
  total: number | null;
  remaining: number;
  expiresAt: string | null;
  status: number | null;
}

export interface CreditGroupSummary {
  total: number | null;
  remaining: number;
  batchCount: number;
}

export interface ExpirySummary {
  nextExpiresAt: string | null;
  nextRemaining: number | null;
  nextLabel: string | null;
  activeBatchCount: number;
  activeRemaining: number;
  batches: CreditBatch[];
}

export interface WorkBuddySnapshot {
  provider: "workbuddy";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
  };
  bucket: QuotaBucket;
  breakdown: {
    free: CreditGroupSummary | null;
    paid: CreditGroupSummary | null;
  };
  expiry: ExpirySummary;
  warnings: string[];
  sourceNote: string;
}

export interface DeepSeekBalanceInfo {
  currency: string;
  total: number;
  granted: number;
  toppedUp: number;
}

export interface DeepSeekSnapshot {
  provider: "deepseek";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
  };
  bucket: QuotaBucket;
  isAvailable: boolean;
  balances: DeepSeekBalanceInfo[];
  primaryCurrency: string;
  warnings: string[];
  sourceNote: string;
}

export interface TraePack {
  id: string;
  label: string;
  productType: string | null;
  total: number | null;
  used: number | null;
  remaining: number | null;
  expiresAt: string | null;
}

export interface TraeWindowUsage {
  startDate: string;
  endDate: string;
  totalUsage: number | null;
}

export interface TraeSnapshot {
  provider: "trae";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
  };
  bucket: QuotaBucket;
  planName: string | null;
  planExpiresAt: string | null;
  windowUsage: TraeWindowUsage | null;
  packs: TraePack[];
  warnings: string[];
  sourceNote: string;
}

export type DoubaoWorkPackKind = "plan" | "gift" | "other";

export interface DoubaoWorkPack {
  id: string;
  label: string;
  kind: DoubaoWorkPackKind;
  total: number | null;
  used: number | null;
  remaining: number | null;
  expiresAt: string | null;
}

export interface DoubaoWorkSnapshot {
  provider: "doubao-work";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
  };
  bucket: QuotaBucket;
  planName: string | null;
  planProductName: string | null;
  planExpiresAt: string | null;
  planRemaining: number | null;
  giftRemaining: number | null;
  packs: DoubaoWorkPack[];
  warnings: string[];
  sourceNote: string;
}

export interface QoderQuotaSummary {
  total: number | null;
  used: number | null;
  remaining: number | null;
}

export interface QoderPack {
  id: string;
  label: string;
  source: string | null;
  total: number | null;
  remaining: number | null;
  expiresAt: string | null;
  status: string | null;
}

export interface QoderSnapshot {
  provider: "qoder";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
  };
  bucket: QuotaBucket;
  planName: string | null;
  nextRefreshAt: string | null;
  planQuota: QoderQuotaSummary | null;
  resourceQuota: QoderQuotaSummary | null;
  dedicatedQuota: QoderQuotaSummary | null;
  packs: QoderPack[];
  warnings: string[];
  sourceNote: string;
}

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

export interface LoomySnapshot {
  provider: "loomy";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
    userId: string | null;
    nickname: string | null;
    maskedPhone: string | null;
  };
  bucket: QuotaBucket;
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
  warnings: string[];
  sourceNote: string;
}

export interface AntDigitalPackage {
  id: string;
  label: string;
  packageCode: string | null;
  sourceType: string | null;
  status: string | null;
  total: number | null;
  used: number | null;
  remaining: number | null;
  effectiveAt: string | null;
  expiresAt: string | null;
  expireDays: number | null;
  isCurrentDeducting: boolean;
}

export interface AntDigitalSnapshot {
  provider: "antdigital";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
    userId: string | null;
    tenantId: string | null;
    displayName: string | null;
  };
  bucket: QuotaBucket;
  totalCredit: number | null;
  totalRemainingCredit: number;
  totalConsumedCredit: number | null;
  monthlyConsumedCredit: number | null;
  activePackageCount: number;
  nearestExpireDays: number | null;
  nearestExpirePackageName: string | null;
  packages: AntDigitalPackage[];
  warnings: string[];
  sourceNote: string;
}

export interface QiniuRespack {
  id: string;
  label: string;
  quantity: number;
  itemName: string | null;
  itemCode: string | null;
  zoneName: string | null;
  availableTime: string | null;
  policy: string | null;
  status: string;
  statusLabel: string;
  unit: string;
  total: number | null;
  used: number | null;
  remaining: number | null;
  validFrom: string | null;
  expiresAt: string | null;
  orderHash: string | null;
  updatedAt: string | null;
}

export interface QiniuMonthOverviewItem {
  id: string;
  itemName: string;
  zoneName: string | null;
  availableTime: string | null;
  unit: string;
  totalSurplus: number | null;
  monthUsed: number | null;
  monthRemain: number | null;
}

export interface QiniuSnapshot {
  provider: "qiniu";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
    userId: string | null;
    displayName: string | null;
  };
  bucket: QuotaBucket;
  totalPacks: number;
  activePacks: number;
  inUsePacks: number;
  expiringSoonPacks: number;
  primaryUnit: string;
  packs: QiniuRespack[];
  monthOverview: QiniuMonthOverviewItem[];
  warnings: string[];
  sourceNote: string;
}

export interface ArkModelActivation {
  id: string;
  foundationModelName: string;
  displayName: string;
  vendorName: string | null;
  state: string | null;
  active: boolean;
  hasFreeUsage: boolean;
  freeTotal: number | null;
  freeUsed: number | null;
  freeReclaimed: number | null;
  freeRemaining: number | null;
}

export interface ArkSnapshot {
  provider: "ark";
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
    displayName: string | null;
  };
  bucket: QuotaBucket;
  totalFreeTokens: number;
  totalFreeUsed: number;
  totalFreeReclaimed: number;
  totalFreeRemaining: number;
  activeModelCount: number;
  totalModelCount: number;
  models: ArkModelActivation[];
  warnings: string[];
  sourceNote: string;
}

export type ProviderSnapshot =
  | WorkBuddySnapshot
  | DeepSeekSnapshot
  | TraeSnapshot
  | DoubaoWorkSnapshot
  | QoderSnapshot
  | LoomySnapshot
  | AntDigitalSnapshot
  | QiniuSnapshot
  | ArkSnapshot;

export type ProviderErrorCode =
  | "AUTH_REQUIRED"
  | "UPSTREAM_HTTP_ERROR"
  | "UPSTREAM_BUSINESS_ERROR"
  | "UPSTREAM_INVALID_RESPONSE"
  | "NETWORK_ERROR"
  | "TIMEOUT";

export type QuotaStatus = "ok" | "not_configured" | "auth_required" | "error";

export interface QuotaEnvelope {
  status: QuotaStatus;
  snapshot: ProviderSnapshot | null;
  stale: boolean;
  cached: boolean;
  checkedAt: string;
  error: {
    code: string;
    message: string;
  } | null;
}
