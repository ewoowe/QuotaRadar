import type { ProviderSnapshotBase } from "../../core/types.js";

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

export interface QoderSnapshot extends ProviderSnapshotBase {
  provider: "qoder";
  account: {
    isPaidUser: boolean | null;
  };
  planName: string | null;
  nextRefreshAt: string | null;
  planQuota: QoderQuotaSummary | null;
  resourceQuota: QoderQuotaSummary | null;
  dedicatedQuota: QoderQuotaSummary | null;
  packs: QoderPack[];
}
