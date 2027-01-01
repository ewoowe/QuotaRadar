import { DOUBAO_WORK_OVERVIEW_URL } from "./constants.js";
import { normalizeDoubaoWorkSnapshot } from "./normalize.js";
import type { QuotaEnvelope } from "../../core/types.js";

export interface DoubaoWorkDirectClientOptions {
  getCookie(): Promise<string | null>;
  fetchImpl?: typeof fetch | undefined;
  now?: () => Date;
}

const BROWSER_HEADERS = {
  Accept: "application/json, text/plain, */*",
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  Referer: "https://www.doubao.com/member/quota-management",
  Origin: "https://www.doubao.com",
};

/**
 * Calls the same Doubao web overview endpoint directly with a saved Cookie
 * header, without launching a browser or relying on page-injected anti-bot
 * signing. Used when the user provides a logged-in Cookie from their browser.
 */
export class DoubaoWorkDirectClient {
  private readonly getCookie: () => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;

  constructor(options: DoubaoWorkDirectClientOptions) {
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
          code: "DOUBAO_WORK_NOT_CONFIGURED",
          message: "尚未提供豆包工作 Cookie，请写入 .secrets/doubao-work.cookie。",
        },
      };
    }

    try {
      const response = await this.fetchImpl(DOUBAO_WORK_OVERVIEW_URL, {
        method: "POST",
        headers: { ...BROWSER_HEADERS, Cookie: cookie },
        body: JSON.stringify({}),
      });
      const json: unknown = await response.json();
      const root =
        json && typeof json === "object"
          ? (json as Record<string, unknown>)
          : null;
      const code = root?.code;

      if (code === 710012001 || response.status === 401 || response.status === 403) {
        return {
          status: "auth_required",
          snapshot: null,
          stale: false,
          cached: false,
          checkedAt,
          error: {
            code: "DOUBAO_WORK_AUTH_REQUIRED",
            message: "豆包 Cookie 已失效，请重新从已登录的豆包网页复制 Cookie。",
          },
        };
      }
      if (!response.ok || code !== 0 || !root?.data) {
        const message =
          (typeof root?.msg === "string" && root.msg) ||
          (typeof root?.message === "string" && root.message) ||
          `豆包工作额度接口返回异常（HTTP ${response.status}）。`;
        return {
          status: "error",
          snapshot: null,
          stale: false,
          cached: false,
          checkedAt,
          error: { code: "DOUBAO_WORK_UPSTREAM_ERROR", message },
        };
      }

      const snapshot = normalizeDoubaoWorkSnapshot({ overview: json }, this.now());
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
          code: "DOUBAO_WORK_NETWORK_ERROR",
          message: `直连豆包工作额度接口失败：${
            error instanceof Error ? error.message : String(error)
          }`,
        },
      };
    }
  }
}
