import type { ProviderSnapshotBase } from "../../core/types.js";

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

export interface ArkSnapshot extends ProviderSnapshotBase {
  provider: "ark";
  account: {
    isPaidUser: boolean | null;
    displayName: string | null;
  };
  totalFreeTokens: number;
  totalFreeUsed: number;
  totalFreeReclaimed: number;
  totalFreeRemaining: number;
  activeModelCount: number;
  totalModelCount: number;
  models: ArkModelActivation[];
}
