import type { ProviderSnapshotBase } from "../../core/types.js";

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

export interface DoubaoWorkSnapshot extends ProviderSnapshotBase {
  provider: "doubao-work";
  account: {
    isPaidUser: boolean | null;
  };
  planName: string | null;
  planProductName: string | null;
  planExpiresAt: string | null;
  planRemaining: number | null;
  giftRemaining: number | null;
  packs: DoubaoWorkPack[];
}
