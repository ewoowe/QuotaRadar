import type { QuotaEnvelope } from "../../core/types.js";
import { QODER_BASE_URL, QODER_DASHBOARD_URL, QODER_USAGE_PATH, QODER_USERPLAN_PATH } from "./constants.js";
import { normalizeQoderSnapshot } from "./normalize.js";
import { qoderCsrfToken } from "./cookie.js";

export interface QoderDirectClientOptions {
  getCookie(): Promise<string | null>;
  fetchImpl?: typeof fetch | undefined;
  now?: () => Date;
}

const BROWSER_HEADERS = {
  Accept: "application/json, text/plain, */*",
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  Referer: QODER_DASHBOARD_URL,
  "x-requested-with": "XMLHttpRequest",
};

function errorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (typeof record.errorMessage === "string" && record.errorMessage) {
      return record.errorMessage;
    }
    if (typeof record.message === "string" && record.message) {
      return record.message;
    }
  }
  return fallback;
}

/**
 * Calls the same Qoder CN web endpoints directly with a saved Cookie header,
 * without launching a browser. Used when the user provides a logged-in Cookie
 * from their browser. The CSRF token is taken from the `qoder_csrf_token`
 * cookie when present (the page itself reads `window.csrfToken`).
 */
export class QoderDirectClient {
  private readonly getCookie: () => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;

  constructor(options: QoderDirectClientOptions) {
    this.getCookie = options.getCookie;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => new Date());
  }

  async fetchSnapshot(): Promise<QuotaEnvelope> {
    const checkedAt = this.now().toISOString();
    const cookie = await this.getCookie();
    if (!cookie) {
      return {
        status: "not_configured",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt,
        error: {
          code: "QODER_NOT_CONFIGURED",
          message: "尚未提供 Qoder CN Cookie，请写入 .secrets/qoder.cookie。",
        },
      };
    }

    const csrf = qoderCsrfToken(cookie);
    const headers: Record<string, string> = { ...BROWSER_HEADERS, Cookie: cookie };
    if (csrf) {
      headers["X-CSRF-TOKEN"] = csrf;
    }

    let usage: unknown = null;
    try {
      const usageResponse = await this.fetchImpl(`${QODER_BASE_URL}${QODER_USAGE_PATH}`, {
        method: "GET",
        headers,
      });
      const usageJson: unknown = await usageResponse.json().catch(() => null);
      if (
        usageResponse.status === 401 ||
        usageResponse.status === 403 ||
        (usageJson &&
          typeof usageJson === "object" &&
          (usageJson as Record<string, unknown>).errorCode === "Unauthorized")
      ) {
        return {
          status: "auth_required",
          snapshot: null,
          stale: false,
          cached: false,
          checkedAt,
          error: {
            code: "QODER_AUTH_REQUIRED",
            message: "Qoder CN Cookie 已失效，请重新从已登录的用量页复制 Cookie。",
          },
        };
      }
      if (!usageResponse.ok || !usageJson || typeof usageJson !== "object") {
        return {
          status: "error",
          snapshot: null,
          stale: false,
          cached: false,
          checkedAt,
          error: {
            code: "QODER_UPSTREAM_ERROR",
            message: errorMessage(
              usageJson,
              `Qoder CN 用量接口返回异常（HTTP ${usageResponse.status}）。`,
            ),
          },
        };
      }
      usage = usageJson;
    } catch (error) {
      return {
        status: "error",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt,
        error: {
          code: "QODER_NETWORK_ERROR",
          message: `直连 Qoder CN 用量接口失败：${
            error instanceof Error ? error.message : String(error)
          }`,
        },
      };
    }

    let userPlan: unknown = null;
    let userPlanError: string | null = null;
    try {
      const planResponse = await this.fetchImpl(`${QODER_BASE_URL}${QODER_USERPLAN_PATH}`, {
        method: "GET",
        headers,
      });
      const planJson: unknown = await planResponse.json().catch(() => null);
      if (!planResponse.ok || !planJson) {
        userPlanError = `Qoder CN 订阅接口暂不可用（HTTP ${planResponse.status}）。`;
      } else {
        userPlan = planJson;
      }
    } catch {
      userPlanError = "Qoder CN 订阅接口暂不可用（网络错误）。";
    }

    try {
      const snapshot = normalizeQoderSnapshot({ usage, userPlan, userPlanError }, this.now());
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
      return {
        status: "error",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt,
        error: {
          code: "QODER_UPSTREAM_ERROR",
          message: `Qoder CN 用量数据解析失败：${
            error instanceof Error ? error.message : String(error)
          }`,
        },
      };
    }
  }
}
