export interface TraeCheckLoginResult {
  ok: boolean;
  code?: "AUTH_REQUIRED" | "NETWORK_ERROR" | "UPSTREAM_ERROR";
  message?: string;
}

export interface TraeCollectSuccess {
  ok: true;
  payload: {
    entitlement: unknown;
    usageWindow: unknown;
    usageWindowError: string | null;
    windowStartDate?: string;
    windowEndDate?: string;
  };
}

export interface TraeCollectFailure {
  ok: false;
  code: "AUTH_REQUIRED" | "NETWORK_ERROR" | "UPSTREAM_ERROR";
  message: string;
}

export type TraeCollectResult = TraeCollectSuccess | TraeCollectFailure;

/**
 * Injected as plain JavaScript strings (not functions passed to page.evaluate)
 * so tsx/esbuild's `__name` helper in dev mode can never leak into the page.
 * Both functions are fully self-contained and never read cookie/JWT values
 * beyond the Authorization header passed in from the browser's own requests.
 */
export const TRAE_CHECK_LOGIN_FUNCTION = String.raw`async function () {
  try {
    const response = await fetch("https://api.trae.cn/cloudide/api/v3/trae/CheckLogin", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json, text/plain, */*",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ GetNickNameEditStatus: true })
    });
    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, code: "AUTH_REQUIRED", message: "Trae 登录态无效。" };
    }
    if (!response.ok) {
      return { ok: false, code: "UPSTREAM_ERROR", message: "Trae 登录检查失败（HTTP " + response.status + "）。" };
    }
    const result = data && typeof data === "object" ? data.Result : null;
    if (result && result.IsLogin === true && result.UserID) {
      return { ok: true };
    }
    return { ok: false, code: "AUTH_REQUIRED", message: "Trae 尚未登录。" };
  } catch (error) {
    return { ok: false, code: "NETWORK_ERROR", message: "无法连接 Trae 登录检查接口。" };
  }
}`;

export function buildTraeCheckLoginExpression(): string {
  return `(${TRAE_CHECK_LOGIN_FUNCTION})()`;
}

export const TRAE_COLLECT_FUNCTION = String.raw`async function (authHeader, startDate, endDate) {
  const call = async function (url, body) {
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json, text/plain, */*",
          "Content-Type": "application/json",
          Authorization: authHeader
        },
        body: JSON.stringify(body)
      });
    } catch (error) {
      return { networkError: true, status: 0, json: null };
    }
    let json = null;
    try {
      json = await response.json();
    } catch (error) {
      json = null;
    }
    return { networkError: false, status: response.status, json: json };
  };

  const isAuthError = function (result) {
    if (result.status === 401 || result.status === 403) {
      return true;
    }
    const json = result.json;
    if (!json || typeof json !== "object") {
      return false;
    }
    return json.code === 401 || json.code === 40100;
  };

  const isOk = function (result) {
    if (result.networkError || result.status < 200 || result.status >= 300) {
      return false;
    }
    const json = result.json;
    if (!json || typeof json !== "object") {
      return false;
    }
    if (typeof json.code === "number" && json.code !== 0) {
      return false;
    }
    if (typeof json.code === "string" && json.code !== "" && json.code !== "0") {
      return false;
    }
    return true;
  };

  const failureMessage = function (result, fallback) {
    if (result.networkError) {
      return "无法在当前页面内连接 Trae 接口，请检查网络。";
    }
    const json = result.json;
    const detail =
      json && typeof json === "object" && typeof json.msg === "string" && json.msg
        ? "（" + json.msg.slice(0, 100) + "）"
        : json && typeof json === "object" && typeof json.message === "string" && json.message
          ? "（" + json.message.slice(0, 100) + "）"
          : "";
    return fallback + "（HTTP " + result.status + "）" + detail + "。";
  };

  const entitlement = await call(
    "https://api.trae.cn/trae/api/v2/pay/user_current_entitlement_list",
    { require_usage: true, full_data: true }
  );

  if (isAuthError(entitlement)) {
    return { ok: false, code: "AUTH_REQUIRED", message: "Trae 登录态已失效，请重新扫码登录。" };
  }
  if (!isOk(entitlement)) {
    return {
      ok: false,
      code: entitlement.networkError ? "NETWORK_ERROR" : "UPSTREAM_ERROR",
      message: failureMessage(entitlement, "Trae 权益接口返回异常")
    };
  }

  const usage = await call(
    "https://api.trae.cn/trae/api/v1/pay/query_user_usage_window",
    { start_date: startDate, end_date: endDate }
  );

  if (isAuthError(usage)) {
    return { ok: false, code: "AUTH_REQUIRED", message: "Trae 登录态已失效，请重新扫码登录。" };
  }
  const usageOk = isOk(usage);

  return {
    ok: true,
    payload: {
      entitlement: entitlement.json,
      usageWindow: usageOk ? usage.json : null,
      usageWindowError: usageOk ? null : failureMessage(usage, "Trae 用量窗口接口暂不可用"),
      windowStartDate: startDate,
      windowEndDate: endDate
    }
  };
}`;

export function buildTraeCollectExpression(
  authHeader: string,
  startDate: string,
  endDate: string,
): string {
  return `(${TRAE_COLLECT_FUNCTION})(${JSON.stringify(authHeader)}, ${JSON.stringify(startDate)}, ${JSON.stringify(endDate)})`;
}
