import { ProviderError } from "../../core/errors.js";
import type { WorkBuddySnapshot } from "../../core/types.js";
import {
  WORKBUDDY_BASE_URL,
  WORKBUDDY_ENDPOINTS,
  WORKBUDDY_FALLBACK_PACKAGE_CODES,
  WORKBUDDY_USER_AGENT,
} from "./constants.js";
import {
  asRecord,
  asRecordArray,
  normalizeWorkBuddySnapshot,
  type RawRecord,
} from "./normalize.js";
import { extractAccounts } from "./parse.js";
import { hasWorkBuddySessionCookie } from "./cookie.js";

export interface QuotaFetcher {
  fetchQuota(cookie: string): Promise<WorkBuddySnapshot>;
}

export interface WorkBuddyClientOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_MESSAGE_LENGTH = 160;

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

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

export class WorkBuddyClient implements QuotaFetcher {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: WorkBuddyClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.baseUrl = (options.baseUrl ?? WORKBUDDY_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async fetchQuota(cookie: string): Promise<WorkBuddySnapshot> {
    if (!hasWorkBuddySessionCookie(cookie)) {
      throw new ProviderError(
        "AUTH_REQUIRED",
        "Cookie 中缺少登录会话（session / session_2）。请从 billing/meter 请求复制完整 Cookie；只复制统计或路由 Cookie 无法查询额度。",
        { retryable: false },
      );
    }

    const fetchedAt = new Date();
    const summaryBody = await this.postJson(WORKBUDDY_ENDPOINTS.summary, {}, cookie);
    const summaryData = asRecord(summaryBody.data);

    if (!summaryData) {
      throw new ProviderError(
        "UPSTREAM_INVALID_RESPONSE",
        "WorkBuddy 汇总接口返回格式异常。",
      );
    }

    const summaryPackages = asRecordArray(summaryData.Packages);
    const summaryCodes = summaryPackages
      .map((item) => (typeof item.PackageCode === "string" ? item.PackageCode.trim() : ""))
      .filter((code) => code.length > 0);
    const packageCodes = Array.from(
      new Set([...summaryCodes, ...WORKBUDDY_FALLBACK_PACKAGE_CODES]),
    );

    const packageRequestBody = {
      PackageCodes: packageCodes,
      Status: [0, 3],
      PageNumber: 1,
      PageSize: 100,
    };

    const [freeResult, paidResult] = await Promise.allSettled([
      this.postJson(WORKBUDDY_ENDPOINTS.freePackages, packageRequestBody, cookie),
      this.postJson(WORKBUDDY_ENDPOINTS.paidPackages, packageRequestBody, cookie),
    ]);

    const warnings: string[] = [];
    let freeAccounts: RawRecord[] = [];
    let paidAccounts: RawRecord[] = [];
    const authErrors: ProviderError[] = [];

    if (freeResult.status === "fulfilled") {
      freeAccounts = extractAccounts(freeResult.value);
    } else if (freeResult.reason instanceof ProviderError) {
      if (freeResult.reason.code === "AUTH_REQUIRED") {
        authErrors.push(freeResult.reason);
      } else {
        warnings.push("免费积分批次接口暂不可用，到期明细可能不完整。");
      }
    }

    if (paidResult.status === "fulfilled") {
      paidAccounts = extractAccounts(paidResult.value);
    } else if (paidResult.reason instanceof ProviderError) {
      if (paidResult.reason.code === "AUTH_REQUIRED") {
        authErrors.push(paidResult.reason);
      } else {
        warnings.push("付费加量包接口暂不可用，到期明细可能不完整。");
      }
    }

    const firstAuthError = authErrors[0];
    if (firstAuthError) {
      throw firstAuthError;
    }

    return normalizeWorkBuddySnapshot({
      summary: summaryData,
      freeAccounts,
      paidAccounts,
      fetchedAt,
      warnings,
    });
  }

  private async postJson(
    path: string,
    body: unknown,
    cookie: string,
  ): Promise<RawRecord> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Cookie: cookie,
            Origin: this.baseUrl,
            Referer: `${this.baseUrl}/profile/plans-usage`,
            "User-Agent": WORKBUDDY_USER_AGENT,
          },
          body: JSON.stringify(body),
          redirect: "error",
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError(
            "TIMEOUT",
            "访问 WorkBuddy 接口超时，请稍后重试。",
          );
        }
        throw new ProviderError(
          "NETWORK_ERROR",
          "无法连接 WorkBuddy 接口，请检查网络或代理设置。",
        );
      }

      let text: string;
      try {
        text = await response.text();
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError(
            "TIMEOUT",
            "读取 WorkBuddy 接口响应超时，请稍后重试。",
          );
        }
        throw new ProviderError(
          "NETWORK_ERROR",
          "读取 WorkBuddy 接口响应失败。",
        );
      }

      if (response.status === 401 || response.status === 403) {
        throw new ProviderError(
          "AUTH_REQUIRED",
          "WorkBuddy 登录态已失效或无权访问，请更新登录 Cookie。",
          { httpStatus: response.status, retryable: false },
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        if (!response.ok) {
          throw new ProviderError(
            "UPSTREAM_HTTP_ERROR",
            `WorkBuddy 接口请求失败（HTTP ${response.status}）。`,
            { httpStatus: response.status },
          );
        }
        throw new ProviderError(
          "UPSTREAM_INVALID_RESPONSE",
          "WorkBuddy 接口返回了无法解析的响应。",
        );
      }

      const payload = asRecord(parsed);
      if (!payload) {
        throw new ProviderError(
          "UPSTREAM_INVALID_RESPONSE",
          "WorkBuddy 接口返回格式异常。",
        );
      }

      const errorField = payload.error;
      if (typeof errorField === "string" && errorField.trim() !== "") {
        if (errorField === "invalid_token" || errorField === "invalid_grant") {
          throw new ProviderError(
            "AUTH_REQUIRED",
            "WorkBuddy 登录态已失效或无权访问，请更新登录 Cookie。",
            { httpStatus: response.status, retryable: false },
          );
        }
        throw new ProviderError(
          "UPSTREAM_BUSINESS_ERROR",
          `WorkBuddy 接口返回错误：${truncate(errorField.trim(), MAX_MESSAGE_LENGTH)}`,
          { httpStatus: response.status, retryable: false },
        );
      }

      if (!response.ok) {
        throw new ProviderError(
          "UPSTREAM_HTTP_ERROR",
          `WorkBuddy 接口请求失败（HTTP ${response.status}）。`,
          { httpStatus: response.status },
        );
      }

      const code = parseCode(payload.code);
      if (code !== null && code !== 0 && code !== 200) {
        const message =
          firstMessage(payload.msg, payload.message) ?? "未知业务错误";
        throw new ProviderError(
          "UPSTREAM_BUSINESS_ERROR",
          `WorkBuddy 接口返回业务错误（code=${code}）：${truncate(message, MAX_MESSAGE_LENGTH)}`,
          { httpStatus: response.status, retryable: false },
        );
      }

      return payload;
    } finally {
      clearTimeout(timeout);
    }
  }
}

function firstMessage(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return null;
}
