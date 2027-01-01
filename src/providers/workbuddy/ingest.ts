import { ProviderError } from "../../core/errors.js";
import type { QuotaSource } from "../../core/types.js";
import type { WorkBuddySnapshot } from "./types.js";
import {
  WORKBUDDY_EXTENSION_SOURCE_NOTE,
  WORKBUDDY_PLAYWRIGHT_SOURCE_NOTE,
} from "./constants.js";
import {
  extractAccounts,
  extractSummaryData,
  isSuccessfulApiBody,
} from "./parse.js";
import { asRecord, normalizeWorkBuddySnapshot, type RawRecord } from "./normalize.js";

function readOptionalAccounts(
  value: unknown,
  warning: string,
  warnings: string[],
): RawRecord[] {
  if (value === null || value === undefined || !isSuccessfulApiBody(value)) {
    warnings.push(warning);
    return [];
  }
  return extractAccounts(value);
}

export interface WorkBuddySnapshotBuildOptions {
  source?: QuotaSource;
  sourceNote?: string;
}

/**
 * Builds a normalised snapshot from raw quota API responses collected inside
 * an authenticated browser page (either by the extension or Playwright).
 * Only quota responses are passed in — never cookies or page content.
 */
export function buildWorkBuddySnapshotFromIngest(
  payload: unknown,
  fetchedAt: Date = new Date(),
  options: WorkBuddySnapshotBuildOptions = {},
): WorkBuddySnapshot {
  const body = asRecord(payload);
  if (!body) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "扩展上报的数据格式无效。");
  }

  const summary = asRecord(body.summary);
  if (!summary) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "扩展上报的数据缺少 summary。");
  }

  if (!isSuccessfulApiBody(summary)) {
    const errorField =
      typeof summary.error === "string" && summary.error.trim() !== ""
        ? summary.error.trim().slice(0, 80)
        : "非成功响应";
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      `扩展上报的 WorkBuddy 汇总响应无效（${errorField}）。`,
    );
  }

  const summaryData = extractSummaryData(summary);
  if (!summaryData) {
    throw new ProviderError("UPSTREAM_INVALID_RESPONSE", "扩展上报的 WorkBuddy 汇总数据为空。");
  }

  const warnings: string[] = [];
  const freeAccounts = readOptionalAccounts(
    body.freePackages,
    "免费积分批次接口暂不可用，到期明细可能不完整。",
    warnings,
  );
  const paidAccounts = readOptionalAccounts(
    body.paidPackages,
    "付费加量包接口暂不可用，到期明细可能不完整。",
    warnings,
  );

  const snapshot = normalizeWorkBuddySnapshot({
    summary: summaryData,
    freeAccounts,
    paidAccounts,
    fetchedAt,
    warnings,
  });

  const source = options.source ?? "browser_extension";
  const sourceNote =
    options.sourceNote ??
    (source === "playwright"
      ? WORKBUDDY_PLAYWRIGHT_SOURCE_NOTE
      : WORKBUDDY_EXTENSION_SOURCE_NOTE);

  return {
    ...snapshot,
    bucket: { ...snapshot.bucket, source },
    sourceNote,
  };
}
