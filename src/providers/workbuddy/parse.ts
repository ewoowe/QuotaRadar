import { asRecord, asRecordArray, type RawRecord } from "./normalize.js";

function parseCode(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

/**
 * True for HTTP-200-style WorkBuddy billing envelopes: no `error` field and a
 * code of 0, 200 or no code at all. Playwright only collects successful
 * responses, but the snapshot builder re-checks before normalising them.
 */
export function isSuccessfulApiBody(body: unknown): boolean {
  const record = asRecord(body);
  if (!record) {
    return false;
  }
  const errorField = record.error;
  if (typeof errorField === "string" && errorField.trim() !== "") {
    return false;
  }
  const code = parseCode(record.code);
  return code === null || code === 0 || code === 200;
}

export function extractSummaryData(body: unknown): RawRecord | null {
  const record = asRecord(body);
  return record ? asRecord(record.data) : null;
}

/**
 * Account lists have appeared under a few different response envelopes
 * (`data.Accounts`, `data.Packages`, `data.Response.Data.Accounts`, ...).
 * Keep all known shapes in one place for both the HTTP client and Playwright collection.
 */
export function extractAccounts(body: unknown): RawRecord[] {
  if (Array.isArray(body)) {
    return asRecordArray(body);
  }

  const record = asRecord(body);
  if (!record) {
    return [];
  }

  if (Array.isArray(record.data)) {
    return asRecordArray(record.data);
  }

  const data = asRecord(record.data);
  const candidates: unknown[] = [];

  if (data) {
    candidates.push(data.Accounts, data.Packages);
    const dataResponse = asRecord(data.Response);
    const dataResponseBody = dataResponse ? asRecord(dataResponse.Data) : null;
    if (dataResponseBody) {
      candidates.push(dataResponseBody.Accounts, dataResponseBody.Packages);
    }
  }

  const rootResponse = asRecord(record.Response);
  const rootResponseBody = rootResponse ? asRecord(rootResponse.Data) : null;
  if (rootResponseBody) {
    candidates.push(rootResponseBody.Accounts, rootResponseBody.Packages);
  }

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return asRecordArray(candidate);
    }
  }

  return [];
}
