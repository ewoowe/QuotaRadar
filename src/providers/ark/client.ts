import { ProviderError } from "../../core/errors.js";
import { arkApiUrl, ARK_REFERER, ARK_USER_AGENT } from "./constants.js";
import { findArkCsrfToken } from "./cookie.js";

export interface ArkQuotaFetcher {
  fetchQuota(cookie: string): Promise<ArkRawPayload>;
}

export interface ArkRawPayload {
  items: unknown[];
  totalCount: number | null;
}

export interface ArkClientOptions {
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 20;
const MAX_MESSAGE_LENGTH = 160;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

function readStringField(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return null;
}

function readNumberField(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function extractTopError(payload: unknown): { code: string | null; message: string | null } | null {
  if (!isRecord(payload)) {
    return null;
  }
  const metadata = isRecord(payload.ResponseMetadata) ? payload.ResponseMetadata : null;
  const error = metadata && isRecord(metadata.Error)
    ? metadata.Error
    : isRecord(payload.Error)
      ? payload.Error
      : null;
  if (!error) {
    return null;
  }
  return {
    code: readStringField(error, ["Code", "code"]),
    message: readStringField(error, ["Message", "message"]),
  };
}

function isAuthError(code: string | null, message: string | null): boolean {
  const combined = `${code ?? ""} ${message ?? ""}`.toLowerCase();
  return /(notlogin|not[\s_-]*log(?:ged)?[\s_-]*in|invalidcsrf|csrf[\s_-]*token|loginrequired|session[\s_-]*(?:expired|invalid)|unauthorized|unauthenticated|authentication|invalid[\s_-]*token|token[\s_-]*expired|not[\s_-]*login|未登录|登录已过期|登录失效)/i.test(
    combined,
  );
}

function authRequiredMessage(code?: string | null, message?: string | null): string {
  const detail = [code, message].filter((item): item is string => Boolean(item && item.trim())).join("：");
  if (detail) {
    return `火山方舟登录态已失效或 Cookie 无效（${truncate(detail, 80)}），请重新扫码登录或粘贴新的 Cookie。`;
  }
  return "火山方舟登录态已失效或 Cookie 无效，请重新扫码登录或粘贴新的 Cookie。";
}

function unwrapResult(payload: unknown): unknown {
  if (!isRecord(payload)) {
    return payload;
  }
  if ("Result" in payload) {
    return payload.Result;
  }
  if ("Data" in payload) {
    return payload.Data;
  }
  return payload;
}

function extractItems(payload: unknown): { items: unknown[]; totalCount: number | null } {
  const data = unwrapResult(payload);
  if (!isRecord(data)) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "火山方舟模型开通接口返回格式异常。",
    );
  }
  const container = Array.isArray(data.Items)
    ? data
    : isRecord(data.Data) && Array.isArray(data.Data.Items)
      ? data.Data
      : isRecord(data.Result) && Array.isArray(data.Result.Items)
        ? data.Result
        : null;
  if (!container || !Array.isArray(container.Items)) {
    throw new ProviderError(
      "UPSTREAM_INVALID_RESPONSE",
      "火山方舟模型开通接口未返回模型列表。",
    );
  }
  return {
    items: container.Items,
    totalCount: readNumberField(container, ["TotalCount", "Total", "TotalNumber"]),
  };
}

export class ArkClient implements ArkQuotaFetcher {
  private readonly fetchImpl: typeof fetch;
  private readonly apiBaseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: ArkClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.apiBaseUrl = (options.apiBaseUrl ?? arkApiUrl("")).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async fetchQuota(cookie: string): Promise<ArkRawPayload> {
    const header = cookie.trim();
    if (header === "") {
      throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
        retryable: false,
      });
    }
    const csrfToken = findArkCsrfToken(header);
    if (!csrfToken) {
      throw new ProviderError(
        "AUTH_REQUIRED",
        "火山方舟 Cookie 缺少 csrfToken（登录态无效），请重新扫码登录，或从已登录的 console.volcengine.com 请求头复制完整 Cookie。",
        { retryable: false },
      );
    }

    const allItems: unknown[] = [];
    let reportedTotal: number | null = null;

    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const result = await this.requestPage(header, csrfToken, page);
      if (result.totalCount !== null) {
        reportedTotal = result.totalCount;
      }
      allItems.push(...result.items);
      if (result.items.length === 0 || result.items.length < PAGE_SIZE) {
        break;
      }
      if (reportedTotal !== null && allItems.length >= reportedTotal) {
        break;
      }
    }

    return {
      items: allItems,
      totalCount: reportedTotal,
    };
  }

  private async requestPage(
    cookie: string,
    csrfToken: string,
    page: number,
  ): Promise<{ items: unknown[]; totalCount: number | null }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const url = `${this.apiBaseUrl}/ListModelActivations`;

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method: "POST",
          headers: {
            Accept: "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9",
            "Content-Type": "application/json",
            Cookie: cookie,
            Origin: "https://console.volcengine.com",
            Referer: ARK_REFERER,
            "User-Agent": ARK_USER_AGENT,
            "X-Csrf-Token": csrfToken,
          },
          body: JSON.stringify({
            PageNumber: page,
            PageSize: PAGE_SIZE,
            SortOrder: "Asc",
            SortBy: "VendorName",
            WithPrice: false,
            WithFreeUsage: true,
          }),
          redirect: "manual",
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError("TIMEOUT", "访问火山方舟接口超时，请稍后重试。");
        }
        throw new ProviderError(
          "NETWORK_ERROR",
          "无法连接火山方舟接口，请检查网络或代理设置。",
        );
      }

      const location =
        response.headers && typeof response.headers.get === "function"
          ? response.headers.get("location") ?? ""
          : "";
      if (response.status >= 300 && response.status < 400) {
        if (/login|signin|auth|oauth|douyin|passport/i.test(location)) {
          throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
            httpStatus: response.status,
            retryable: false,
          });
        }
        throw new ProviderError(
          "UPSTREAM_HTTP_ERROR",
          `火山方舟接口返回了重定向（HTTP ${response.status}）。`,
          { httpStatus: response.status },
        );
      }

      let text: string;
      try {
        text = await response.text();
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError("TIMEOUT", "读取火山方舟接口响应超时，请稍后重试。");
        }
        throw new ProviderError("NETWORK_ERROR", "读取火山方舟接口响应失败。");
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        if (
          response.status >= 200 &&
          response.status < 300 &&
          /(<html|<!doctype\s+html|登录|signin|login)/i.test(text)
        ) {
          throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
            httpStatus: response.status,
            retryable: false,
          });
        }
        if (!response.ok) {
          throw new ProviderError(
            "UPSTREAM_HTTP_ERROR",
            `火山方舟接口请求失败（HTTP ${response.status}）。`,
            { httpStatus: response.status },
          );
        }
        throw new ProviderError(
          "UPSTREAM_INVALID_RESPONSE",
          "火山方舟接口返回了无法解析的响应。",
        );
      }

      const topError = extractTopError(parsed);
      if (topError) {
        if (
          response.status === 401 ||
          response.status === 403 ||
          isAuthError(topError.code, topError.message)
        ) {
          throw new ProviderError(
            "AUTH_REQUIRED",
            authRequiredMessage(topError.code, topError.message),
            { httpStatus: response.status, retryable: false },
          );
        }
        const code = topError.code ? `${topError.code}：` : "";
        const message = topError.message
          ? truncate(topError.message, MAX_MESSAGE_LENGTH)
          : "上游业务处理失败";
        throw new ProviderError(
          "UPSTREAM_BUSINESS_ERROR",
          `火山方舟接口返回错误：${code}${message}。`,
          { httpStatus: response.status },
        );
      }

      if (response.status === 401 || response.status === 403) {
        throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
          httpStatus: response.status,
          retryable: false,
        });
      }
      if (!response.ok) {
        throw new ProviderError(
          "UPSTREAM_HTTP_ERROR",
          `火山方舟接口请求失败（HTTP ${response.status}）。`,
          { httpStatus: response.status },
        );
      }

      return extractItems(parsed);
    } finally {
      clearTimeout(timeout);
    }
  }
}
