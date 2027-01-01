import type { ProviderErrorCode } from "./types.js";

interface ProviderErrorOptions {
  httpStatus?: number;
  retryable?: boolean;
}

const RETRYABLE_CODES: ReadonlySet<ProviderErrorCode> = new Set([
  "UPSTREAM_HTTP_ERROR",
  "NETWORK_ERROR",
  "TIMEOUT",
]);

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly httpStatus: number | null;
  readonly retryable: boolean;

  constructor(code: ProviderErrorCode, message: string, options: ProviderErrorOptions = {}) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.httpStatus = options.httpStatus ?? null;
    this.retryable = options.retryable ?? RETRYABLE_CODES.has(code);
  }
}
