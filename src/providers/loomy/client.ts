import type { QuotaEnvelope } from "../../core/types.js";
import {
  LOOMY_API_PREFIX,
  LOOMY_BASE_URL,
  LOOMY_EXPECTED_USER_HEADER,
  LOOMY_PATHS,
  LOOMY_USAGE_URL,
} from "./constants.js";
import { hasLoomyCookie } from "./cookie.js";
import { normalizeLoomySnapshot, type LoomyRawPayload } from "./normalize.js";

export interface LoomyDirectClientOptions {
  getCookie(): Promise<string | null>;
  fetchImpl?: typeof fetch | undefined;
  now?: () => Date;
}

const BROWSER_HEADERS = {
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "zh-CN,zh;q=0.9",
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  Referer: LOOMY_USAGE_URL,
};

interface ApiResult {
  networkError: boolean;
  status: number;
  json: unknown;
  data: unknown;
  authError: boolean;
  message: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function errorText(payload: unknown): string {
  if (!isRecord(payload)) {
    return "";
  }
  for (const key of ["error", "errorMessage", "message"]) {
    const value = payload[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

function isAuthFailure(status: number, payload: unknown): boolean {
  if (status === 401 || status === 403) {
    return true;
  }
  if (!isRecord(payload)) {
    return false;
  }
  const code = typeof payload.code === "string" ? payload.code : "";
  return /unauthenticated|auth/i.test(code);
}

/**
 * Calls the same Loomy workspace endpoints the profile/usage page uses, with a
 * saved `loomy_web_session` Cookie and no browser. Optional sections (profile,
 * consumption ledger, credit records) degrade to warnings when they fail.
 */
export class LoomyDirectClient {
  private readonly getCookie: () => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;

  constructor(options: LoomyDirectClientOptions) {
    this.getCookie = options.getCookie;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => new Date());
  }

  async fetchSnapshot(): Promise<QuotaEnvelope> {
    const checkedAt = this.now().toISOString();
    const cookie = await this.getCookie();
    if (!cookie || !hasLoomyCookie(cookie)) {
      return {
        status: "not_configured",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt,
        error: {
          code: "LOOMY_NOT_CONFIGURED",
          message:
            "尚未提供有效的 Loomy Cookie（需要 loomy_web_session），请写入 .secrets/loomy.cookie 或在 Loomy 页面粘贴 Cookie。",
        },
      };
    }

    const headers: Record<string, string> = { ...BROWSER_HEADERS, Cookie: cookie };

    const call = async (path: string, extraHeaders: Record<string, string> = {}): Promise<ApiResult> => {
      let response: Response;
      try {
        response = await this.fetchImpl(`${LOOMY_BASE_URL}${LOOMY_API_PREFIX}${path}`, {
          method: "GET",
          headers: { ...headers, ...extraHeaders },
        });
      } catch (error) {
        return {
          networkError: true,
          status: 0,
          json: null,
          data: null,
          authError: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
      let json: unknown = null;
      try {
        json = await response.json();
      } catch {
        json = null;
      }
      const authError = isAuthFailure(response.status, json);
      const ok = response.ok && isRecord(json) && json.success === true;
      return {
        networkError: false,
        status: response.status,
        json,
        data: ok && isRecord(json) ? json.data : null,
        authError,
        message: errorText(json),
      };
    };

    const authRequired = (): QuotaEnvelope => ({
      status: "auth_required",
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt,
      error: {
        code: "LOOMY_AUTH_REQUIRED",
        message:
          "Loomy Cookie 已失效（loomy_web_session 未登录），请重新从已登录的 Loomy 页面复制 Cookie。",
      },
    });

    const errorEnvelope = (code: string, message: string): QuotaEnvelope => ({
      status: "error",
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt,
      error: { code, message },
    });

    const me = await call(LOOMY_PATHS.me);
    if (me.authError) {
      return authRequired();
    }
    if (me.networkError) {
      return errorEnvelope("LOOMY_NETWORK_ERROR", `直连 Loomy 账号接口失败：${me.message}`);
    }
    if (!isRecord(me.data)) {
      return errorEnvelope(
        "LOOMY_UPSTREAM_ERROR",
        `Loomy 账号接口返回异常（HTTP ${me.status}）${me.message ? `：${me.message}` : "。"}`,
      );
    }
    const userId = typeof me.data.userId === "string" ? me.data.userId : "";
    if (!userId) {
      return errorEnvelope("LOOMY_UPSTREAM_ERROR", "Loomy 账号接口未返回用户 ID。");
    }
    const scopedHeaders = { [LOOMY_EXPECTED_USER_HEADER]: userId };

    const [summary, usage] = await Promise.all([
      call(LOOMY_PATHS.pointsSummary, scopedHeaders),
      call(LOOMY_PATHS.pointsUsage, scopedHeaders),
    ]);
    if (summary.authError || usage.authError) {
      return authRequired();
    }
    if (summary.networkError || usage.networkError) {
      return errorEnvelope(
        "LOOMY_NETWORK_ERROR",
        `直连 Loomy 积分接口失败：${summary.networkError ? summary.message : usage.message}`,
      );
    }
    if (!isRecord(summary.data)) {
      return errorEnvelope(
        "LOOMY_UPSTREAM_ERROR",
        `Loomy 积分汇总接口返回异常（HTTP ${summary.status}）${summary.message ? `：${summary.message}` : "。"}`,
      );
    }
    if (!isRecord(usage.data)) {
      return errorEnvelope(
        "LOOMY_UPSTREAM_ERROR",
        `Loomy 用量接口返回异常（HTTP ${usage.status}）${usage.message ? `：${usage.message}` : "。"}`,
      );
    }

    const optional = async (
      path: string,
      label: string,
    ): Promise<{ data: unknown; error: string | null; authError: boolean }> => {
      const result = await call(path, scopedHeaders);
      if (result.authError) {
        return { data: null, error: null, authError: true };
      }
      if (result.networkError) {
        return { data: null, error: `Loomy ${label}接口暂不可用（网络错误）。`, authError: false };
      }
      if (!isRecord(result.data)) {
        return {
          data: null,
          error: `Loomy ${label}接口暂不可用（HTTP ${result.status}）${result.message ? `：${result.message}` : "。"}`,
          authError: false,
        };
      }
      return { data: result.data, error: null, authError: false };
    };

    const [profile, chat, other, records] = await Promise.all([
      optional(LOOMY_PATHS.profile, "个人资料"),
      optional(LOOMY_PATHS.consumptionChat, "会话消耗"),
      optional(LOOMY_PATHS.consumptionOther, "消耗记录"),
      optional(LOOMY_PATHS.creditRecords, "积分明细"),
    ]);
    if (profile.authError || chat.authError || other.authError || records.authError) {
      return authRequired();
    }

    const raw: LoomyRawPayload = {
      me: me.data,
      profile: profile.data,
      profileError: profile.error,
      summary: summary.data,
      usage: usage.data,
      chat: chat.data,
      chatError: chat.error,
      other: other.data,
      otherError: other.error,
      records: records.data,
      recordsError: records.error,
    };

    try {
      const snapshot = normalizeLoomySnapshot(raw, this.now());
      return {
        status: "ok",
        snapshot: {
          ...snapshot,
          bucket: { ...snapshot.bucket, source: "web_session" },
        },
        stale: false,
        cached: false,
        checkedAt,
        error: null,
      };
    } catch (error) {
      return errorEnvelope(
        "LOOMY_UPSTREAM_ERROR",
        `Loomy 积分数据解析失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
