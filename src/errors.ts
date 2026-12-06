export interface GifsApiErrorOptions {
  status: number;
  code?: string;
  message: string;
  retryAfter?: number | null;
  body?: unknown;
  cause?: unknown;
}

export function statusToErrorCode(status: number): string {
  switch (status) {
    case 400:
      return "bad_request";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 408:
      return "timeout";
    case 422:
      return "validation_error";
    case 429:
      return "rate_limited";
    default:
      if (status >= 500 && status <= 599) {
        return "server_error";
      }
      return "api_error";
  }
}

export function parseRetryAfter(headerValue: string | null | undefined, nowMs = Date.now()): number | null {
  if (!headerValue) {
    return null;
  }
  const trimmed = headerValue.trim();
  if (!trimmed) {
    return null;
  }
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.ceil(asSeconds);
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diffSeconds = Math.ceil((parsedDate - nowMs) / 1000);
    return Math.max(0, diffSeconds);
  }
  return null;
}

export class GifsApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | null;
  readonly body: unknown;

  constructor(options: GifsApiErrorOptions) {
    super(
      options.message,
      options.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = "GifsApiError";
    this.status = options.status;
    this.code = options.code ?? statusToErrorCode(options.status);
    this.retryAfter = options.retryAfter ?? null;
    this.body = options.body;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isGifsApiError(error: unknown): error is GifsApiError {
  return error instanceof GifsApiError;
}
