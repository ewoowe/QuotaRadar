import type { ProviderSnapshotBase } from "../../core/types.js";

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

export interface AntDigitalSnapshot extends ProviderSnapshotBase {
  provider: "antdigital";
  account: {
    isPaidUser: boolean | null;
    userId: string | null;
    tenantId: string | null;
    displayName: string | null;
  };
  totalCredit: number | null;
  totalRemainingCredit: number;
  totalConsumedCredit: number | null;
  monthlyConsumedCredit: number | null;
  activePackageCount: number;
  nearestExpireDays: number | null;
  nearestExpirePackageName: string | null;
  packages: AntDigitalPackage[];
}
