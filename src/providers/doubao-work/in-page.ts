import { DOUBAO_WORK_OVERVIEW_URL } from "./constants.js";

export interface DoubaoWorkCheckLoginResult {
  ok: boolean;
  code?: "AUTH_REQUIRED" | "NETWORK_ERROR" | "UPSTREAM_ERROR";
  message?: string;
}

export interface DoubaoWorkCollectSuccess {
  ok: true;
  payload: {
    overview: unknown;
  };
}

export interface DoubaoWorkCollectFailure {
  ok: false;
  code: "AUTH_REQUIRED" | "NETWORK_ERROR" | "UPSTREAM_ERROR";
  message: string;
}

export type DoubaoWorkCollectResult =
  | DoubaoWorkCollectSuccess
  | DoubaoWorkCollectFailure;

/**
 * Injected as a plain JavaScript string (not a function passed to
 * page.evaluate) so tsx/esbuild's `__name` helper in dev mode can never leak
 * into the page. It only calls the same private overview endpoint the Doubao
 * subscription / quota-management page uses, with the browser's own cookies.
 */
export const DOUBAO_WORK_COLLECT_FUNCTION = String.raw`async function (overviewUrl) {
  var response;
  try {
    response = await fetch(overviewUrl, {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json, text/plain, */*",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({})
    });
  } catch (error) {
    return { ok: false, code: "NETWORK_ERROR", message: "无法在当前页面内连接豆包额度接口，请检查网络。" };
  }

  if (response.status === 401 || response.status === 403) {
    return { ok: false, code: "AUTH_REQUIRED", message: "豆包工作登录态已失效，请重新扫码登录。" };
  }

  var json = null;
  try {
    json = await response.json();
  } catch (error) {
    json = null;
  }

  var messageText = "";
  if (json && typeof json === "object") {
    if (typeof json.msg === "string") messageText = json.msg;
    else if (typeof json.message === "string") messageText = json.message;
  }
  if (
    json &&
    typeof json === "object" &&
    (json.code === 710012001 ||
      /login invalid/i.test(String(json.message || "")) ||
      /登录已过期|请重新登录|未登录/.test(String(json.msg || "")))
  ) {
    return { ok: false, code: "AUTH_REQUIRED", message: "豆包工作登录态已失效，请重新扫码登录。" };
  }

  if (response.status < 200 || response.status >= 300) {
    var detail = messageText ? "（" + messageText.slice(0, 100) + "）" : "";
    return { ok: false, code: "UPSTREAM_ERROR", message: "豆包工作额度接口返回异常（HTTP " + response.status + "）" + detail + "。" };
  }

  if (!json || typeof json !== "object") {
    return { ok: false, code: "UPSTREAM_ERROR", message: "豆包工作额度接口返回了无法解析的响应。" };
  }

  if (typeof json.code === "number" && json.code !== 0) {
    var codeDetail = messageText ? "：" + messageText.slice(0, 100) : "";
    return { ok: false, code: "UPSTREAM_ERROR", message: "豆包工作额度接口返回错误" + codeDetail + "。" };
  }

  if (!json.data || typeof json.data !== "object" || Array.isArray(json.data)) {
    return { ok: false, code: "UPSTREAM_ERROR", message: "豆包工作额度接口未返回额度数据。" };
  }

  return { ok: true, payload: { overview: json } };
}`;

export function buildDoubaoWorkCollectExpression(): string {
  return `(${DOUBAO_WORK_COLLECT_FUNCTION})(${JSON.stringify(DOUBAO_WORK_OVERVIEW_URL)})`;
}
