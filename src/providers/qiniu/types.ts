import type { ProviderSnapshotBase } from "../../core/types.js";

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

export interface QiniuSnapshot extends ProviderSnapshotBase {
  provider: "qiniu";
  account: {
    isPaidUser: boolean | null;
    userId: string | null;
    displayName: string | null;
  };
  totalPacks: number;
  activePacks: number;
  inUsePacks: number;
  expiringSoonPacks: number;
  primaryUnit: string;
  packs: QiniuRespack[];
  monthOverview: QiniuMonthOverviewItem[];
}
