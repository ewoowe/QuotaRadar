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

/**
 * Structural contract shared by all provider snapshots. Provider-specific
 * snapshot shapes live next to their adapter under `src/providers/<id>/types.ts`.
 */
export interface ProviderSnapshotBase {
  provider: string;
  providerLabel: string;
  fetchedAt: string;
  account: {
    isPaidUser: boolean | null;
  };
  bucket: QuotaBucket;
  warnings: string[];
  sourceNote: string;
}

export type ProviderErrorCode =
  | "AUTH_REQUIRED"
  | "UPSTREAM_HTTP_ERROR"
  | "UPSTREAM_BUSINESS_ERROR"
  | "UPSTREAM_INVALID_RESPONSE"
  | "NETWORK_ERROR"
  | "TIMEOUT";

export type QuotaStatus = "ok" | "not_configured" | "auth_required" | "error";

export interface QuotaEnvelope<TSnapshot extends ProviderSnapshotBase = ProviderSnapshotBase> {
  status: QuotaStatus;
  snapshot: TSnapshot | null;
  stale: boolean;
  cached: boolean;
  checkedAt: string;
  error: {
    code: string;
    message: string;
  } | null;
}
