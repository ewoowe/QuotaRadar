import { ProviderError } from "../../core/errors.js";
import {
  ANTDIGITAL_BASE_URL,
  ANTDIGITAL_REFERER,
  ANTDIGITAL_USER_AGENT,
  ANTDIGITAL_USER_INFO_PATH,
  antDigitalOverviewPath,
  antDigitalPackagesPath,
} from "./constants.js";

export interface AntDigitalQuotaFetcher {
  fetchQuota(cookie: string): Promise<AntDigitalRawPayload>;
}

export interface AntDigitalRawPayload {
  userInfo: unknown;
  overview: unknown;
  packages: unknown;
  packagesError: string | null;
}

export interface AntDigitalClientOptions {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") {
    return value.trim();
  }
  return null;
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
  return textField(payload, [
    "errorMessage",
    "errorDetail",
    "message",
    "msg",
    "error",
  ]);
}

function isAuthPayload(payload: unknown): boolean {
  if (!isRecord(payload)) {
    return false;
  }
  const code = String(payload.errorCode ?? payload.code ?? payload.error ?? "")
    .trim()
    .toLowerCase();
  if (
    [
      "10001",
      "10002",
      "401",
      "403",
      "unauthorized",
      "unauthenticated",
      "auth_required",
      "not_login",
    ].includes(code)
  ) {
    return true;
  }
  const message = [
    extractErrorMessage(payload) ?? "",
    typeof payload.errorDetail === "string" ? payload.errorDetail : "",
  ].join(" ");
  return /(verifyusersession failed|未登录|请先登录|登录已过期|登录失效|登录态|session\s*(?:invalid|expired)|not logged in|unauthenticated|unauthorized)/i.test(
    message,
  );
}

function unwrapData(payload: unknown): unknown {
  if (isRecord(payload) && "data" in payload) {
    return payload.data;
  }
  return payload;
}

function authRequiredMessage(): string {
  return "蚂蚁数科 MaaS 登录态已失效或 Cookie 无效，请重新登录后粘贴新的 Cookie。";
}

export class AntDigitalClient implements AntDigitalQuotaFetcher {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: AntDigitalClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.baseUrl = (options.baseUrl ?? ANTDIGITAL_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async fetchQuota(cookie: string): Promise<AntDigitalRawPayload> {
    const header = cookie.trim();
    if (header === "") {
      throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
        retryable: false,
      });
    }

    const userInfo = await this.getJson(ANTDIGITAL_USER_INFO_PATH, header);
    if (!isRecord(userInfo.data)) {
      throw new ProviderError(
        "UPSTREAM_INVALID_RESPONSE",
        "蚂蚁数科账号接口返回格式异常，未能读取租户信息。",
      );
    }

    const tenantId =
      nonEmptyString(userInfo.data.tenantId) ??
      nonEmptyString(userInfo.data.tenant_id) ??
      nonEmptyString(userInfo.data.userId) ??
      nonEmptyString(userInfo.data.id);
    if (!tenantId) {
      throw new ProviderError(
        "UPSTREAM_INVALID_RESPONSE",
        "蚂蚁数科账号接口未返回租户或用户 ID。",
      );
    }

    const overview = await this.getJson(antDigitalOverviewPath(tenantId), header);
    if (!isRecord(overview.data)) {
      throw new ProviderError(
        "UPSTREAM_INVALID_RESPONSE",
        "蚂蚁数科 Token Plan 额度接口返回格式异常。",
      );
    }

    let packages: unknown = null;
    let packagesError: string | null = null;
    try {
      const packagesResult = await this.getJson(antDigitalPackagesPath(tenantId), header);
      packages = packagesResult.data;
    } catch (error) {
      if (error instanceof ProviderError && error.code === "AUTH_REQUIRED") {
        throw error;
      }
      packagesError =
        error instanceof ProviderError
          ? error.message
          : "蚂蚁数科套餐包明细接口暂时不可用。";
    }

    return {
      userInfo: userInfo.data,
      overview: overview.data,
      packages,
      packagesError,
    };
  }

  private async getJson(path: string, cookie: string): Promise<JsonCallResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method: "GET",
          headers: {
            Accept: "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9",
            Cookie: cookie,
            Referer: ANTDIGITAL_REFERER,
            "User-Agent": ANTDIGITAL_USER_AGENT,
          },
          redirect: "manual",
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError("TIMEOUT", "访问蚂蚁数科 MaaS 接口超时，请稍后重试。");
        }
        throw new ProviderError(
          "NETWORK_ERROR",
          "无法连接蚂蚁数科 MaaS 接口，请检查网络或代理设置。",
        );
      }

      const location =
        response.headers && typeof response.headers.get === "function"
          ? response.headers.get("location") ?? ""
          : "";
      if (response.status >= 300 && response.status < 400) {
        if (/login|auth|cloudauth/i.test(location)) {
          throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
            httpStatus: response.status,
            retryable: false,
          });
        }
        throw new ProviderError(
          "UPSTREAM_HTTP_ERROR",
          `蚂蚁数科 MaaS 接口返回了重定向（HTTP ${response.status}）。`,
          { httpStatus: response.status },
        );
      }

      let text: string;
      try {
        text = await response.text();
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError("TIMEOUT", "读取蚂蚁数科 MaaS 接口响应超时，请稍后重试。");
        }
        throw new ProviderError("NETWORK_ERROR", "读取蚂蚁数科 MaaS 接口响应失败。");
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
          /(<html|<!doctype\s+html|cloudauth|数字科技统一登录)/i.test(text)
        ) {
          throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
            httpStatus: response.status,
            retryable: false,
          });
        }
        if (!response.ok) {
          throw new ProviderError(
            "UPSTREAM_HTTP_ERROR",
            `蚂蚁数科 MaaS 接口请求失败（HTTP ${response.status}）。`,
            { httpStatus: response.status },
          );
        }
        throw new ProviderError(
          "UPSTREAM_INVALID_RESPONSE",
          "蚂蚁数科 MaaS 接口返回了无法解析的响应。",
        );
      }

      if (!response.ok) {
        if (isAuthPayload(parsed)) {
          throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
            httpStatus: response.status,
            retryable: false,
          });
        }
        const message = extractErrorMessage(parsed);
        throw new ProviderError(
          "UPSTREAM_HTTP_ERROR",
          `蚂蚁数科 MaaS 接口请求失败（HTTP ${response.status}）${
            message ? `：${truncate(message, MAX_MESSAGE_LENGTH)}` : ""
          }。`,
          { httpStatus: response.status },
        );
      }

      if (isAuthPayload(parsed)) {
        throw new ProviderError("AUTH_REQUIRED", authRequiredMessage(), {
          httpStatus: response.status,
          retryable: false,
        });
      }

      if (isRecord(parsed) && parsed.success === false) {
        const message = extractErrorMessage(parsed) ?? "上游业务处理失败";
        throw new ProviderError(
          "UPSTREAM_BUSINESS_ERROR",
          `蚂蚁数科 MaaS 接口返回业务错误：${truncate(message, MAX_MESSAGE_LENGTH)}。`,
        );
      }

      return {
        status: response.status,
        data: unwrapData(parsed),
        raw: parsed,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
