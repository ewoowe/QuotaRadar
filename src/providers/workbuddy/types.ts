import type { ProviderSnapshotBase } from "../../core/types.js";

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

export interface WorkBuddySnapshot extends ProviderSnapshotBase {
  provider: "workbuddy";
  account: {
    isPaidUser: boolean | null;
  };
  breakdown: {
    free: CreditGroupSummary | null;
    paid: CreditGroupSummary | null;
  };
  expiry: ExpirySummary;
}
