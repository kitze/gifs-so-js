import { TtlLruCache } from "./cache.js";
import { GifsApiError, parseRetryAfter, statusToErrorCode } from "./errors.js";
import type {
  GifCategory,
  GifItem,
  GifsClientOptions,
  HealthResponse,
  IterateSearchParams,
  PublicStats,
  RequestOptions,
  SearchParams,
  SearchResponse,
  TenorAutocompleteParams,
  TenorAutocompleteResponse,
  TenorCategoriesParams,
  TenorCategoriesResponse,
  TenorFeaturedParams,
  TenorPostsParams,
  TenorPostsResponse,
  TenorRegisterShareParams,
  TenorSearchParams,
  TenorSearchResponse,
  UsageResponse,
} from "./types.js";

export const DEFAULT_BASE_URL = "https://gifs.so";
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 250;
const MAX_RETRY_DELAY_MS = 10_000;
const DEFAULT_CACHE_TTL_MS = 0;
const DEFAULT_MAX_CACHE_ENTRIES = 200;

type QueryValue = string | number | boolean | null | undefined;
type QueryRecord = Record<string, QueryValue>;

function createAbortError(reason?: unknown): Error {
  if (reason instanceof Error) {
    return reason;
  }
  const error = new Error(typeof reason === "string" && reason ? reason : "The operation was aborted");
  error.name = "AbortError";
  return error;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return signal?.aborted ? Promise.reject(createAbortError(signal.reason)) : Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError(signal.reason));
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal?.reason));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function buildUrl(baseUrl: string, path: string, query?: QueryRecord): string {
  const url = `${baseUrl}${path}`;
  if (!query) {
    return url;
  }
  const entries = Object.entries(query)
    .filter((entry): entry is [string, string | number | boolean] => {
      const value = entry[1];
      if (value === undefined || value === null) {
        return false;
      }
      if (typeof value === "string" && value === "") {
        return false;
      }
      return true;
    })
    .sort(([a], [b]) => a.localeCompare(b));

  if (entries.length === 0) {
    return url;
  }

  const params = new URLSearchParams();
  for (const [key, value] of entries) {
    params.set(key, String(value));
  }
  return `${url}?${params.toString()}`;
}

function extractErrorDetails(
  status: number,
  statusText: string,
  body: unknown,
): { code: string; message: string } {
  let code = statusToErrorCode(status);
  let message = statusText ? `HTTP ${status}: ${statusText}` : `Request failed with status ${status}`;

  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    if (typeof record.code === "string" && record.code.trim()) {
      code = record.code.trim();
    }
    if (typeof record.message === "string" && record.message.trim()) {
      message = record.message.trim();
    } else if (typeof record.error === "string" && record.error.trim()) {
      message = record.error.trim();
    }
  } else if (typeof body === "string" && body.trim()) {
    message = body.trim();
  }

  return { code, message };
}

async function parseErrorBody(response: Response): Promise<unknown> {
  try {
    const text = await response.text();
    if (!text) {
      return null;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  } catch {
    return null;
  }
}

export type TenorAutocompleteOptions = TenorAutocompleteParams & RequestOptions;
export type TenorPostsOptions = TenorPostsParams & RequestOptions;

export class GifsClient {
  readonly #apiKey: string | undefined;
  readonly #baseUrl: string;
  readonly #fetch: typeof globalThis.fetch | undefined;
  readonly #timeoutMs: number;
  readonly #retries: number;
  readonly #retryDelayMs: number;
  readonly #defaultHeaders: HeadersInit | undefined;
  readonly #cache: TtlLruCache;

  constructor(options: GifsClientOptions = {}) {
    const trimmedKey = options.apiKey?.trim();
    this.#apiKey = trimmedKey ? trimmedKey : undefined;
    this.#baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
    this.#fetch = options.fetch;
    this.#timeoutMs =
      options.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : Math.max(0, options.timeoutMs);
    this.#retries =
      options.retries === undefined ? DEFAULT_RETRIES : Math.max(0, Math.floor(options.retries));
    this.#retryDelayMs =
      options.retryDelayMs === undefined
        ? DEFAULT_RETRY_DELAY_MS
        : Math.max(0, options.retryDelayMs);
    this.#defaultHeaders = options.headers;
    this.#cache = new TtlLruCache(
      options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS,
      options.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES,
    );
  }

  /** Configured API base URL with trailing slashes removed. */
  get baseUrl(): string {
    return this.#baseUrl;
  }

  /** Clears all in-memory cached responses on this client instance. */
  clearCache(): void {
    this.#cache.clear();
  }

  /** Search reaction GIFs (`GET /api/rest/gifs`). */
  async search(params: SearchParams = {}, options?: RequestOptions): Promise<SearchResponse> {
    return this.#request<SearchResponse>(
      "GET",
      "/api/rest/gifs",
      {
        query: params.query?.trim(),
        category: params.category?.trim(),
        limit: params.limit,
        offset: params.offset,
      },
      options,
      true,
    );
  }

  /** Fetch a single GIF by ID (`GET /api/rest/gifs/{id}`). */
  async get(id: string, options?: RequestOptions): Promise<GifItem> {
    const trimmed = id.trim();
    if (!trimmed) {
      throw new GifsApiError({
        status: 400,
        code: "invalid_argument",
        message: "GIF id must be a non-empty string",
      });
    }
    return this.#request<GifItem>(
      "GET",
      `/api/rest/gifs/${encodeURIComponent(trimmed)}`,
      undefined,
      options,
      true,
    );
  }

  /** List curated reaction categories (`GET /api/rest/categories`). */
  async categories(options?: RequestOptions): Promise<GifCategory[]> {
    return this.#request<GifCategory[]>("GET", "/api/rest/categories", undefined, options, true);
  }

  /** Inspect authenticated API & MCP request usage and plan limits (`GET /api/rest/usage`). */
  async usage(options?: RequestOptions): Promise<UsageResponse> {
    return this.#request<UsageResponse>("GET", "/api/rest/usage", undefined, options, false);
  }

  /** Fetch catalog counts and public traffic statistics (`GET /api/public/stats`). */
  async stats(options?: RequestOptions): Promise<PublicStats> {
    return this.#request<PublicStats>("GET", "/api/public/stats", undefined, options, true);
  }

  /** Check service liveness (`GET /api/health`). */
  async health(options?: RequestOptions): Promise<HealthResponse> {
    return this.#request<HealthResponse>("GET", "/api/health", undefined, options, false);
  }

  /** Auto-paginating async generator over `search()`. */
  async *iterateSearch(
    params: IterateSearchParams = {},
    options?: RequestOptions,
  ): AsyncGenerator<GifItem, void, undefined> {
    const { maxItems, maxPages, ...searchParams } = params;
    if ((maxItems !== undefined && maxItems <= 0) || (maxPages !== undefined && maxPages <= 0)) {
      return;
    }

    let offset = searchParams.offset ?? 0;
    let yielded = 0;
    let pagesFetched = 0;

    while (true) {
      if (options?.signal?.aborted) {
        throw createAbortError(options.signal.reason);
      }
      if (maxPages !== undefined && pagesFetched >= maxPages) {
        return;
      }

      const page = await this.search({ ...searchParams, offset }, options);
      pagesFetched += 1;

      if (page.items.length === 0) {
        return;
      }

      for (const gif of page.items) {
        yield gif;
        yielded += 1;
        if (maxItems !== undefined && yielded >= maxItems) {
          return;
        }
      }

      if (
        page.nextOffset === null ||
        page.nextOffset === undefined ||
        page.nextOffset <= offset
      ) {
        return;
      }

      offset = page.nextOffset;
    }
  }

  /** Tenor v2 compatible search (`GET /v2/search`). */
  async tenorSearch(
    params: TenorSearchParams = {},
    options?: RequestOptions,
  ): Promise<TenorSearchResponse> {
    return this.#request<TenorSearchResponse>(
      "GET",
      "/v2/search",
      {
        q: params.q?.trim(),
        limit: params.limit,
        pos: params.pos !== undefined ? String(params.pos) : undefined,
        media_filter: params.media_filter ?? params.mediaFilter,
        contentfilter: params.contentfilter ?? params.contentFilter,
        random: params.random !== undefined ? (params.random ? "true" : "false") : undefined,
        locale: params.locale,
        client_key: params.client_key ?? params.clientKey,
        key: params.key,
      },
      options,
      true,
    );
  }

  /** Tenor v2 compatible featured/trending feed (`GET /v2/featured`). */
  async tenorFeatured(
    params: TenorFeaturedParams = {},
    options?: RequestOptions,
  ): Promise<TenorSearchResponse> {
    return this.#request<TenorSearchResponse>(
      "GET",
      "/v2/featured",
      {
        limit: params.limit,
        pos: params.pos !== undefined ? String(params.pos) : undefined,
        media_filter: params.media_filter ?? params.mediaFilter,
        contentfilter: params.contentfilter ?? params.contentFilter,
        locale: params.locale,
        client_key: params.client_key ?? params.clientKey,
        key: params.key,
      },
      options,
      true,
    );
  }

  /** Tenor v2 compatible categories list (`GET /v2/categories`). */
  async tenorCategories(
    params: TenorCategoriesParams = {},
    options?: RequestOptions,
  ): Promise<TenorCategoriesResponse> {
    return this.#request<TenorCategoriesResponse>(
      "GET",
      "/v2/categories",
      {
        locale: params.locale,
        type: params.type,
        client_key: params.client_key ?? params.clientKey,
        key: params.key,
      },
      options,
      true,
    );
  }

  /** Tenor v2 compatible autocomplete (`GET /v2/autocomplete`). */
  async tenorAutocomplete(
    q: string,
    options?: TenorAutocompleteOptions,
  ): Promise<TenorAutocompleteResponse> {
    return this.#request<TenorAutocompleteResponse>(
      "GET",
      "/v2/autocomplete",
      {
        q: q.trim(),
        limit: options?.limit,
        key: options?.key,
      },
      options,
      true,
    );
  }

  /** Tenor v2 compatible search suggestions (`GET /v2/search_suggestions`). */
  async tenorSearchSuggestions(
    q: string,
    options?: TenorAutocompleteOptions,
  ): Promise<TenorAutocompleteResponse> {
    return this.#request<TenorAutocompleteResponse>(
      "GET",
      "/v2/search_suggestions",
      {
        q: q.trim(),
        limit: options?.limit,
        key: options?.key,
      },
      options,
      true,
    );
  }

  /** Tenor v2 compatible post lookup by IDs (`GET /v2/posts`). */
  async tenorPosts(
    ids: string | readonly string[],
    options?: TenorPostsOptions,
  ): Promise<TenorPostsResponse> {
    const normalized = (typeof ids === "string" ? ids.split(",") : ids)
      .map((id) => id.trim())
      .filter(Boolean);

    if (normalized.length === 0) {
      return { results: [] };
    }

    return this.#request<TenorPostsResponse>(
      "GET",
      "/v2/posts",
      {
        ids: normalized.join(","),
        media_filter: options?.media_filter ?? options?.mediaFilter,
        key: options?.key,
      },
      options,
      true,
    );
  }

  /** Tenor v2 compatible share registration (`POST /v2/registershare`). */
  async tenorRegisterShare(
    params: TenorRegisterShareParams,
    options?: RequestOptions,
  ): Promise<Record<string, never>> {
    return this.#request<Record<string, never>>(
      "POST",
      "/v2/registershare",
      {
        id: params.id.trim(),
        q: params.q?.trim(),
        key: params.key,
      },
      options,
      false,
    );
  }

  #buildHeaders(requestHeaders?: HeadersInit): Headers {
    const headers = new Headers(this.#defaultHeaders);
    if (!headers.has("accept")) {
      headers.set("accept", "application/json");
    }
    if (this.#apiKey) {
      headers.set("x-api-key", this.#apiKey);
    }
    if (requestHeaders) {
      const override = new Headers(requestHeaders);
      override.forEach((value, key) => {
        headers.set(key, value);
      });
    }
    return headers;
  }

  async #request<T>(
    method: "GET" | "POST",
    path: string,
    query: QueryRecord | undefined,
    options: RequestOptions | undefined,
    cacheable: boolean,
  ): Promise<T> {
    const url = buildUrl(this.#baseUrl, path, query);
    const useCache =
      cacheable &&
      method === "GET" &&
      this.#cache.enabled &&
      !options?.skipCache &&
      options?.headers === undefined;

    if (useCache) {
      const cached = this.#cache.get<T>(url);
      if (cached !== undefined) {
        return cached;
      }
    }

    const fetchFn = this.#fetch ?? globalThis.fetch;
    if (typeof fetchFn !== "function") {
      throw new GifsApiError({
        status: 0,
        code: "missing_fetch",
        message: "No Fetch API implementation available. Pass `fetch` in GifsClientOptions.",
      });
    }

    const headers = this.#buildHeaders(options?.headers);
    const externalSignal = options?.signal;

    for (let attempt = 0; attempt <= this.#retries; attempt += 1) {
      if (externalSignal?.aborted) {
        throw createAbortError(externalSignal.reason);
      }

      const controller = new AbortController();
      let timedOut = false;
      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      const onExternalAbort = () => {
        controller.abort(externalSignal?.reason);
      };

      if (externalSignal) {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }

      if (this.#timeoutMs > 0 && Number.isFinite(this.#timeoutMs)) {
        timeoutId = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, this.#timeoutMs);
      }

      let response: Response;
      try {
        response = this.#fetch
          ? await this.#fetch(url, { method, headers, signal: controller.signal })
          : await globalThis.fetch(url, { method, headers, signal: controller.signal });
      } catch (err) {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
        if (externalSignal) {
          externalSignal.removeEventListener("abort", onExternalAbort);
        }

        if (externalSignal?.aborted) {
          throw createAbortError(externalSignal.reason);
        }

        const apiError = timedOut
          ? new GifsApiError({
              status: 408,
              code: "timeout",
              message: `Request timed out after ${this.#timeoutMs}ms`,
              cause: err,
            })
          : new GifsApiError({
              status: 0,
              code: "network_error",
              message: err instanceof Error ? err.message : "Network request failed",
              cause: err,
            });

        if (attempt < this.#retries) {
          const delayMs = Math.min(this.#retryDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS);
          await sleep(delayMs, externalSignal);
          continue;
        }
        throw apiError;
      }

      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }

      if (!response.ok) {
        const body = await parseErrorBody(response);
        const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
        const { code, message } = extractErrorDetails(response.status, response.statusText, body);
        const apiError = new GifsApiError({
          status: response.status,
          code,
          message,
          retryAfter,
          body,
        });

        if (attempt < this.#retries && isRetryableStatus(response.status)) {
          const delayMs =
            retryAfter !== null
              ? Math.min(retryAfter * 1000, MAX_RETRY_DELAY_MS)
              : Math.min(this.#retryDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS);
          await sleep(delayMs, externalSignal);
          continue;
        }

        throw apiError;
      }

      let data: T;
      try {
        data = (await response.json()) as T;
      } catch (err) {
        throw new GifsApiError({
          status: response.status,
          code: "invalid_json",
          message: "Failed to parse JSON response from gifs.so",
          cause: err,
        });
      }

      if (useCache) {
        this.#cache.set(url, data);
      }
      return data;
    }

    throw new GifsApiError({
      status: 0,
      code: "network_error",
      message: "Request failed after retries",
    });
  }
}

/** Factory helper for creating a `GifsClient` instance. */
export function createGifsClient(options?: GifsClientOptions): GifsClient {
  return new GifsClient(options);
}
