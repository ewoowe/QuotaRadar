import { ProviderError } from "../../core/errors.js";
import {
  QINIU_BASE_URL,
  QINIU_MONTH_OVERVIEW_PATH,
  QINIU_REFERER,
  QINIU_RESPACK_LIST_PATH,
  QINIU_USER_AGENT,
} from "./constants.js";

export interface QiniuQuotaFetcher {
  fetchQuota(cookie: string): Promise<QiniuRawPayload>;
}

export interface QiniuRawPayload {
  /** Resource pack list data (`{ records, total }` adapted with loaded count). */
  respackList: unknown;
  /** Current-month resource pack usage overview, if available. */
  monthOverview: unknown;
  monthOverviewError: string | null;
}

export interface QiniuClientOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

interface JsonCallResult {
  status: number;
  data: unknown;
  raw: unknown;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_MESSAGE_LENGTH = 160;
const LIST_PAGE_SIZE = 100;
const MAX_LIST_PAGES = 10;
const MAX_MONTH_PAGES = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

function textField(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return null;
}

function extractErrorMessage(payload: unknown): string | null {
  if (!isRecord(payload)) {
    return null;
  }
  return textField(payload, ["message", "msg", "errorMessage", "error", "error_description"]);
}

function numericCode(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function isAuthPayload(payload: unknown): boolean {
  if (!isRecord(payload)) {
    return false;
  }
  const codes = [payload.code, payload.portalProxyCode, payload.statusCode].map(numericCode);
  if (codes.some((code) => code === 401 || code === 403)) {
    return true;
  }
  const codeText = String(payload.code ?? payload.error ?? "").trim().toLowerCase();
  if (
    ["unauthorized", "unauthenticated", "auth_required", "not_login", "not_logged_in"].includes(
      codeText,
    )
  ) {
    return true;
  }
  const message = extractErrorMessage(payload) ?? "";
  return /(unauthorized|unauthenticated|not\s*login|未登录|请先登录|请重新登录|登录已过期|登录失效|登录态|session\s*(?:invalid|expired))/i.test(
    message,
  );
}

function authRequiredMessage(): string {
  return "七牛云登录态已失效或 Cookie 无效，请重新扫码登录或粘贴控制台请求头里的新 Cookie。";
}

function extractRecords(data: unknown): unknown[] | null {
  if (Array.isArray(data)) {
    return data;
  }
  if (!isRecord(data)) {
    return null;
  }
  for (const key of ["records", "list", "items", "data"]) {
    if (Array.isArray(data[key])) {
      return data[key] as unknown[];
    }
  }
  return null;
}

function extractTotal(data: unknown, fallback: number): number {
  if (isRecord(data)) {
    const total = numericCode(data.total ?? data.totalCount ?? data.total_count);
    if (total !== null && total >= 0) {
      return total;
    }
  }
  return fallback;
}

async function fetchAllPages(
  fetchPage: (page: number, pageSize: number) => Promise<JsonCallResult>,
  pageSize: number,
  maxPages: number,
): Promise<unknown> {
  const first = await fetchPage(1, pageSize);
  const firstRecords = extractRecords(first.data);
  if (!firstRecords) {
    return first.data;
  }

  const records = [...firstRecords];
  const total = extractTotal(first.data, firstRecords.length);
  let page = 1;
  while (records.length < total && firstRecords.length > 0 && page < maxPages) {
    page += 1;
    const next = await fetchPage(page, pageSize);
    const nextRecords = extractRecords(next.data) ?? [];
    if (nextRecords.length === 0) {
      break;
    }
    records.push(...nextRecords);
  }

  if (isRecord(first.data)) {
    return {
      ...first.data,
      records,
      total,
      loaded: records.length,
    };
  }
  return { records, total, loaded: records.length };
}

export class QiniuClient implements QiniuQuotaFetcher {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: QiniuClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.baseUrl = (options.baseUrl ?? QINIU_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async fetchQuota(cookie: string): Promise<QiniuRawPayload> {
    const header = cookie.trim();
    if (header === "") {
      throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
        retryable: false,
      });
    }

    const respackList = await fetchAllPages(
      (page, pageSize) =>
        this.requestJson(QINIU_RESPACK_LIST_PATH, header, {
          method: "POST",
          body: {
            item_code: "",
            available_time: "",
            available_zone: "",
            status: [],
            order_hash: "",
            page,
            page_size: pageSize,
          },
        }),
      LIST_PAGE_SIZE,
      MAX_LIST_PAGES,
    );

    let monthOverview: unknown = null;
    let monthOverviewError: string | null = null;
    try {
      monthOverview = await fetchAllPages(
        (page, pageSize) =>
          this.requestJson(
            `${QINIU_MONTH_OVERVIEW_PATH}?page=${page}&page_size=${pageSize}`,
            header,
            { method: "GET" },
          ),
        LIST_PAGE_SIZE,
        MAX_MONTH_PAGES,
      );
    } catch (error) {
      if (error instanceof ProviderError && error.code === "AUTH_REQUIRED") {
        throw error;
      }
      monthOverviewError =
        error instanceof ProviderError
          ? error.message
          : "七牛云当月资源包用量接口暂时不可用。";
    }

    return {
      respackList,
      monthOverview,
      monthOverviewError,
    };
  }

  private async requestJson(
    path: string,
    cookie: string,
    options: { method: "GET" | "POST"; body?: unknown },
  ): Promise<JsonCallResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method: options.method,
          headers: {
            Accept: "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9",
            ...(options.body !== undefined
              ? { "Content-Type": "application/json;charset=UTF-8" }
              : {}),
            Cookie: cookie,
            Origin: this.baseUrl,
            Referer: QINIU_REFERER,
            "User-Agent": QINIU_USER_AGENT,
          },
          ...(options.body !== undefined
            ? { body: JSON.stringify(options.body) }
            : {}),
          redirect: "manual",
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError("TIMEOUT", "访问七牛云控制台接口超时，请稍后重试。");
        }
        throw new ProviderError(
          "NETWORK_ERROR",
          "无法连接七牛云控制台接口，请检查网络或代理设置。",
        );
      }

      const location =
        response.headers && typeof response.headers.get === "function"
          ? response.headers.get("location") ?? ""
          : "";
      if (response.status >= 300 && response.status < 400) {
        if (/login|signin|sign-in|auth|sso/i.test(location)) {
          throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
            httpStatus: response.status,
            retryable: false,
          });
        }
        throw new ProviderError(
          "UPSTREAM_HTTP_ERROR",
          `七牛云控制台接口返回了重定向（HTTP ${response.status}）。`,
          { httpStatus: response.status },
        );
      }

      let text: string;
      try {
        text = await response.text();
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError("TIMEOUT", "读取七牛云控制台接口响应超时，请稍后重试。");
        }
        throw new ProviderError("NETWORK_ERROR", "读取七牛云控制台接口响应失败。");
      }

      if (response.status === 401 || response.status === 403) {
        throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
          httpStatus: response.status,
          retryable: false,
        });
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        if (
          response.status >= 200 &&
          response.status < 300 &&
          /(<html|<!doctype\s+html|sso\.qiniu|portal\.qiniu\.com\/signin|账号密码登录|微信登录)/i.test(
            text,
          )
        ) {
          throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
            httpStatus: response.status,
            retryable: false,
          });
        }
        if (!response.ok) {
          throw new ProviderError(
            "UPSTREAM_HTTP_ERROR",
            `七牛云控制台接口请求失败（HTTP ${response.status}）。`,
            { httpStatus: response.status },
          );
        }
        throw new ProviderError(
          "UPSTREAM_INVALID_RESPONSE",
          "七牛云控制台接口返回了无法解析的响应。",
        );
      }

      if (isAuthPayload(parsed)) {
        throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
          httpStatus: response.status,
          retryable: false,
        });
      }

      if (!response.ok) {
        const message = extractErrorMessage(parsed);
        throw new ProviderError(
          "UPSTREAM_HTTP_ERROR",
          `七牛云控制台接口请求失败（HTTP ${response.status}）${
            message ? `：${truncate(message, MAX_MESSAGE_LENGTH)}` : ""
          }。`,
          { httpStatus: response.status },
        );
      }

      if (isRecord(parsed)) {
        const code = numericCode(parsed.code);
        if (code !== null && code !== 0 && code !== 200) {
          const message = extractErrorMessage(parsed) ?? "上游业务处理失败";
          throw new ProviderError(
            "UPSTREAM_BUSINESS_ERROR",
            `七牛云控制台接口返回业务错误（${code}）：${truncate(message, MAX_MESSAGE_LENGTH)}。`,
          );
        }
      }

      return {
        status: response.status,
        data: isRecord(parsed) && "data" in parsed ? parsed.data : parsed,
        raw: parsed,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
