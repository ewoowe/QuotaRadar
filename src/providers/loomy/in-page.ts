import type { LoomyRawPayload } from "./normalize.js";

export interface LoomyCollectSuccess {
  ok: true;
  payload: LoomyRawPayload;
}

export interface LoomyCollectFailure {
  ok: false;
  code: "AUTH_REQUIRED" | "NETWORK_ERROR" | "UPSTREAM_ERROR";
  message: string;
}

export type LoomyCollectResult = LoomyCollectSuccess | LoomyCollectFailure;

/**
 * Injected as a plain JavaScript string (not a function passed to page.evaluate)
 * so tsx/esbuild's `__name` helper in dev mode can never leak into the page.
 * Runs in the authenticated loomy.xunfei.cn page with the browser's cookies.
 */
export const LOOMY_COLLECT_FUNCTION = String.raw`async function () {
  var prefix = "/api/workspace";

  var text = function (value) {
    return typeof value === "string" ? value.trim() : "";
  };

  var errorText = function (json) {
    if (!json || typeof json !== "object") {
      return "";
    }
    return text(json.error) || text(json.errorMessage) || text(json.message);
  };

  var call = async function (path, extraHeaders) {
    var response;
    try {
      response = await fetch(prefix + path, {
        method: "GET",
        credentials: "include",
        headers: Object.assign(
          {
            Accept: "application/json, text/plain, */*"
          },
          extraHeaders || {}
        )
      });
    } catch (error) {
      return { networkError: true, status: 0, json: null, data: null, authError: false, message: "" };
    }
    var json = null;
    try {
      json = await response.json();
    } catch (error) {
      json = null;
    }
    var code = json && typeof json === "object" && typeof json.code === "string" ? json.code : "";
    var authError = response.status === 401 || response.status === 403 || /unauthenticated|auth/i.test(code);
    var ok = response.ok && json && typeof json === "object" && json.success === true;
    return {
      networkError: false,
      status: response.status,
      json: json,
      data: ok ? (json.data === undefined ? null : json.data) : null,
      authError: authError,
      message: errorText(json)
    };
  };

  var authFailure = {
    ok: false,
    code: "AUTH_REQUIRED",
    message: "Loomy 登录态已失效，请重新登录。"
  };

  var me = await call("/auth/me");
  if (me.authError) {
    return authFailure;
  }
  if (me.networkError) {
    return { ok: false, code: "NETWORK_ERROR", message: "无法在当前页面内连接 Loomy，请检查网络。" };
  }
  if (!me.data || typeof me.data !== "object" || typeof me.data.userId !== "string" || !me.data.userId) {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: "Loomy 账号接口返回异常（HTTP " + me.status + "）" + (me.message ? "：" + me.message : "。")
    };
  }
  var expected = {};
  expected["x-loomy-expected-user-id"] = me.data.userId;

  var summary = await call("/auth/points-summary", expected);
  if (summary.authError) {
    return authFailure;
  }
  if (summary.networkError) {
    return { ok: false, code: "NETWORK_ERROR", message: "无法在当前页面内连接 Loomy，请检查网络。" };
  }
  if (!summary.data || typeof summary.data !== "object") {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: "Loomy 积分汇总接口返回异常（HTTP " + summary.status + "）" + (summary.message ? "：" + summary.message : "。")
    };
  }

  var usage = await call("/points/usage", expected);
  if (usage.authError) {
    return authFailure;
  }
  if (usage.networkError) {
    return { ok: false, code: "NETWORK_ERROR", message: "无法在当前页面内连接 Loomy，请检查网络。" };
  }
  if (!usage.data || typeof usage.data !== "object") {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: "Loomy 用量接口返回异常（HTTP " + usage.status + "）" + (usage.message ? "：" + usage.message : "。")
    };
  }

  var optional = async function (path, label) {
    var result = await call(path, expected);
    if (result.authError) {
      return { data: null, error: null, authError: true };
    }
    if (result.networkError) {
      return { data: null, error: "Loomy " + label + "接口暂不可用（网络错误）。", authError: false };
    }
    if (!result.data || typeof result.data !== "object") {
      return {
        data: null,
        error: "Loomy " + label + "接口暂不可用（HTTP " + result.status + "）" + (result.message ? "：" + result.message : "。"),
        authError: false
      };
    }
    return { data: result.data, error: null, authError: false };
  };

  var profile = await optional("/auth/profile", "个人资料");
  var chat = await optional("/points/consumption?pageNo=1&pageSize=10&view=chat", "会话消耗");
  var other = await optional("/points/consumption?pageNo=1&pageSize=10&view=other", "消耗记录");
  var records = await optional("/points/records?pageNo=1&pageSize=10&direction=credit", "积分明细");
  if (profile.authError || chat.authError || other.authError || records.authError) {
    return authFailure;
  }

  return {
    ok: true,
    payload: {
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
      recordsError: records.error
    }
  };
}`;

export function buildLoomyCollectExpression(): string {
  return `(${LOOMY_COLLECT_FUNCTION})()`;
}
