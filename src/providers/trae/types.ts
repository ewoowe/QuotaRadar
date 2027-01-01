import type { ProviderSnapshotBase } from "../../core/types.js";

export interface TraePack {
  id: string;
  label: string;
  productType: string | null;
  total: number | null;
  used: number | null;
  remaining: number | null;
  expiresAt: string | null;
  active: boolean;
}

export interface TraeWindowUsage {
  startDate: string;
  endDate: string;
  totalUsage: number | null;
}

export interface TraeSnapshot extends ProviderSnapshotBase {
  provider: "trae";
  account: {
    isPaidUser: boolean | null;
  };
  planName: string | null;
  planExpiresAt: string | null;
  windowUsage: TraeWindowUsage | null;
  packs: TraePack[];
}
