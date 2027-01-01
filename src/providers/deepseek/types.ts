import type { ProviderSnapshotBase } from "../../core/types.js";

export interface DeepSeekBalanceInfo {
  currency: string;
  total: number;
  granted: number;
  toppedUp: number;
}

export interface DeepSeekSnapshot extends ProviderSnapshotBase {
  provider: "deepseek";
  account: {
    isPaidUser: boolean | null;
  };
  isAvailable: boolean;
  balances: DeepSeekBalanceInfo[];
  primaryCurrency: string;
}
