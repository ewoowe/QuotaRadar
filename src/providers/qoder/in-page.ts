export interface QoderCollectSuccess {
  ok: true;
  payload: {
    usage: unknown;
    userPlan: unknown;
    userPlanError: string | null;
  };
}

export interface QoderCollectFailure {
  ok: false;
  code: "AUTH_REQUIRED" | "NETWORK_ERROR" | "UPSTREAM_ERROR";
  message: string;
}

export type QoderCollectResult = QoderCollectSuccess | QoderCollectFailure;

/**
 * Injected as a plain JavaScript string (not a function passed to page.evaluate)
 * so tsx/esbuild's `__name` helper in dev mode can never leak into the page.
 * The script runs in the authenticated qoder.com.cn page with cookies and the
 * page's own `window.csrfToken`.
 */
export const QODER_COLLECT_FUNCTION = String.raw`async function () {
  var call = async function (path) {
    var response;
    try {
      response = await fetch(path, {
        method: "GET",
        credentials: "include",
        headers: {
          Accept: "application/json, text/plain, */*",
          "X-CSRF-TOKEN": typeof window !== "undefined" && window.csrfToken ? String(window.csrfToken) : "",
          "x-requested-with": "XMLHttpRequest"
        }
      });
    } catch (error) {
      return { networkError: true, status: 0, json: null };
    }
    var json = null;
    try {
      json = await response.json();
    } catch (error) {
      json = null;
    }
    return { networkError: false, status: response.status, json: json };
  };

  var detail = function (result) {
    var json = result.json;
    if (!json || typeof json !== "object") {
      return "";
    }
    var message = typeof json.errorMessage === "string" && json.errorMessage
      ? json.errorMessage
      : json.error && typeof json.error === "object" && typeof json.error.message === "string"
        ? json.error.message
        : typeof json.message === "string" ? json.message : "";
    return message ? "（" + message.slice(0, 100) + "）" : "";
  };

  var isAuthError = function (result) {
    if (result.status === 401 || result.status === 403) {
      return true;
    }
    var json = result.json;
    if (!json || typeof json !== "object") {
      return false;
    }
    return json.errorCode === "Unauthorized" ||
      json.code === "Unauthorized" ||
      (json.error && json.error.type === "authentication_error");
  };

  var usage = await call("/api/v2/me/usages/big_model_credits");
  if (isAuthError(usage)) {
    return { ok: false, code: "AUTH_REQUIRED", message: "Qoder CN 登录态已失效，请重新扫码登录。" };
  }
  if (usage.networkError) {
    return { ok: false, code: "NETWORK_ERROR", message: "无法在当前页面内连接 Qoder CN，请检查网络。" };
  }
  if (usage.status < 200 || usage.status >= 300 || !usage.json || typeof usage.json !== "object") {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: "Qoder CN 用量接口返回异常（HTTP " + usage.status + "）" + detail(usage) + "。"
    };
  }

  var userPlan = await call("/api/v1/me/userplan");
  var userPlanError = null;
  if (isAuthError(userPlan)) {
    return { ok: false, code: "AUTH_REQUIRED", message: "Qoder CN 登录态已失效，请重新扫码登录。" };
  }
  if (userPlan.networkError || userPlan.status < 200 || userPlan.status >= 300 || !userPlan.json) {
    userPlanError = "Qoder CN 订阅接口暂不可用（HTTP " + userPlan.status + "）" + detail(userPlan) + "。";
  }

  return {
    ok: true,
    payload: {
      usage: usage.json,
      userPlan: userPlanError ? null : userPlan.json,
      userPlanError: userPlanError
    }
  };
}`;

export function buildQoderCollectExpression(): string {
  return `(${QODER_COLLECT_FUNCTION})()`;
}
