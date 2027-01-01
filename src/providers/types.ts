import type { AntDigitalSnapshot } from "./antdigital/types.js";
import type { ArkSnapshot } from "./ark/types.js";
import type { DeepSeekSnapshot } from "./deepseek/types.js";
import type { DoubaoWorkSnapshot } from "./doubao-work/types.js";
import type { LoomySnapshot } from "./loomy/types.js";
import type { QiniuSnapshot } from "./qiniu/types.js";
import type { QoderSnapshot } from "./qoder/types.js";
import type { TraeSnapshot } from "./trae/types.js";
import type { WorkBuddySnapshot } from "./workbuddy/types.js";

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

export type {
  AntDigitalPackage,
  AntDigitalSnapshot,
} from "./antdigital/types.js";
export type { ArkModelActivation, ArkSnapshot } from "./ark/types.js";
export type { DeepSeekBalanceInfo, DeepSeekSnapshot } from "./deepseek/types.js";
export type {
  DoubaoWorkPack,
  DoubaoWorkPackKind,
  DoubaoWorkSnapshot,
} from "./doubao-work/types.js";
export type {
  LoomyConsumptionItem,
  LoomyCreditRecord,
  LoomyPurposeBreakdown,
  LoomySnapshot,
  LoomyUsageDay,
} from "./loomy/types.js";
export type {
  QiniuMonthOverviewItem,
  QiniuRespack,
  QiniuSnapshot,
} from "./qiniu/types.js";
export type {
  QoderPack,
  QoderQuotaSummary,
  QoderSnapshot,
} from "./qoder/types.js";
export type {
  TraePack,
  TraeSnapshot,
  TraeWindowUsage,
} from "./trae/types.js";
export type {
  CreditBatch,
  CreditBatchKind,
  CreditGroupSummary,
  ExpirySummary,
  WorkBuddySnapshot,
} from "./workbuddy/types.js";
