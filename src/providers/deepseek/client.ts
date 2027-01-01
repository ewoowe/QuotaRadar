import { ProviderError } from "../../core/errors.js";
import {
  DEEPSEEK_BALANCE_PATH,
  DEEPSEEK_BASE_URL,
  DEEPSEEK_USER_AGENT,
} from "./constants.js";

export interface DeepSeekQuotaFetcher {
  fetchBalance(apiKey: string): Promise<unknown>;
}

export interface DeepSeekClientOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_MESSAGE_LENGTH = 160;

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

function extractErrorMessage(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  const errorField = record.error;
  if (typeof errorField === "string" && errorField.trim() !== "") {
    return errorField.trim();
  }
  if (typeof errorField === "object" && errorField !== null) {
    const nested = errorField as Record<string, unknown>;
    if (typeof nested.message === "string" && nested.message.trim() !== "") {
      return nested.message.trim();
    }
  }
  if (typeof record.message === "string" && record.message.trim() !== "") {
    return record.message.trim();
  }
  if (typeof record.msg === "string" && record.msg.trim() !== "") {
    return record.msg.trim();
  }
  return null;
}

export class DeepSeekClient implements DeepSeekQuotaFetcher {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: DeepSeekClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.baseUrl = (options.baseUrl ?? DEEPSEEK_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async fetchBalance(apiKey: string): Promise<unknown> {
    const key = apiKey.trim();
    if (key === "") {
      throw new ProviderError(
        "AUTH_REQUIRED",
        "DeepSeek API Key 为空，请检查 DEEPSEEK_API_KEY 或 .secrets/deepseek.api_key。",
        { retryable: false },
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}${DEEPSEEK_BALANCE_PATH}`, {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${key}`,
            "User-Agent": DEEPSEEK_USER_AGENT,
          },
          redirect: "error",
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError("TIMEOUT", "访问 DeepSeek 接口超时，请稍后重试。");
        }
        throw new ProviderError(
          "NETWORK_ERROR",
          "无法连接 DeepSeek 接口，请检查网络或代理设置。",
        );
      }

      let text: string;
      try {
        text = await response.text();
      } catch {
        if (controller.signal.aborted) {
          throw new ProviderError("TIMEOUT", "读取 DeepSeek 接口响应超时，请稍后重试。");
        }
        throw new ProviderError("NETWORK_ERROR", "读取 DeepSeek 接口响应失败。");
      }

      if (response.status === 401 || response.status === 403) {
        throw new ProviderError(
          "AUTH_REQUIRED",
          "DeepSeek API Key 无效或无权限，请检查 DEEPSEEK_API_KEY。",
          { httpStatus: response.status, retryable: false },
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        if (!response.ok) {
          throw new ProviderError(
            "UPSTREAM_HTTP_ERROR",
            `DeepSeek 接口请求失败（HTTP ${response.status}）。`,
            { httpStatus: response.status },
          );
        }
        throw new ProviderError(
          "UPSTREAM_INVALID_RESPONSE",
          "DeepSeek 接口返回了无法解析的响应。",
        );
      }

      if (!response.ok) {
        const message = extractErrorMessage(parsed);
        throw new ProviderError(
          "UPSTREAM_HTTP_ERROR",
          `DeepSeek 接口请求失败（HTTP ${response.status}）${
            message ? `：${truncate(message, MAX_MESSAGE_LENGTH)}` : ""
          }。`,
          { httpStatus: response.status },
        );
      }

      return parsed;
    } finally {
      clearTimeout(timeout);
    }
  }
}
