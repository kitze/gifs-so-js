export interface GifItem {
  id: string;
  title: string;
  description?: string | null;
  tags: string[];
  sourceUrl?: string | null;
  width: number;
  height: number;
  gifUrl: string;
  mp4Url: string | null;
  thumbnailUrl: string;
}

export type SponsorLayout = "bold" | "poster" | "minimal" | (string & {});

export type SponsorPlan = "standard" | "sidebar" | "premium" | (string & {});

export interface SponsorCard {
  id: string;
  name: string;
  description: string;
  url: string;
  clickUrl?: string | null;
  imageUrl?: string | null;
  layout?: SponsorLayout;
  plan?: SponsorPlan;
  sponsored: true;
  targetQueries?: string[];
  intentMatched?: boolean;
}

/** Alias matching the OpenAPI schema name for sponsor cards. */
export type SponsorPlacement = SponsorCard;

export interface SearchParams {
  query?: string;
  category?: string;
  limit?: number;
  offset?: number;
}

export interface IterateSearchParams extends SearchParams {
  /** Stop yielding after this many GIFs across all pages. */
  maxItems?: number;
  /** Stop fetching after this many API pages. */
  maxPages?: number;
}

export interface SearchResponse {
  items: GifItem[];
  total: number;
  nextOffset: number | null;
  rankingVersion?: string;
  sponsors?: SponsorCard[];
}

export interface GifCategory {
  id: string;
  name: string;
  count: number;
  cover?: GifItem | null;
}

export interface UsageDailyEntry {
  id: number;
  user_id: number;
  day: string;
  transport: string;
  operation: string;
  requests: number;
}

export interface UsageKeyBucket {
  id: number;
  owner_id: string;
  api_key_id: number;
  day: string;
  transport: string;
  operation: string;
  requests: number;
}

export interface UsageResponse {
  plan: string;
  planName?: string;
  dayConsumed: number;
  dayLimit: number;
  minuteLimit: number;
  day?: string;
  daily?: UsageDailyEntry[];
  buckets?: UsageKeyBucket[];
}

export interface PublicStats {
  totalGifs: number;
  totalCategories: number;
  rankingVersion: string;
  monthlyVisitors: number;
  monthlyPageviews: number;
  recentVisitors: number;
  recentPageviews: number | null;
  updatedAt: string;
}

export interface HealthResponse {
  ok: boolean;
  service?: string;
}

export interface TenorMediaFormat {
  url: string;
  duration: number;
  preview: string;
  dims: [number, number];
  size: number;
}

export type TenorMediaFormatKey =
  | "gif"
  | "mediumgif"
  | "tinygif"
  | "nanogif"
  | "preview"
  | "gifpreview"
  | "tinygifpreview"
  | "nanogifpreview"
  | "mp4"
  | "tinymp4"
  | "nanomp4"
  | "loopedmp4"
  | (string & {});

export interface TenorResult {
  id: string;
  title: string;
  content_description: string;
  content_description_source: string;
  created: number;
  hasaudio: boolean;
  tags: string[];
  flags: string[];
  bg_color: string;
  url: string;
  itemurl: string;
  media_formats: Partial<Record<TenorMediaFormatKey, TenorMediaFormat>>;
}

export interface TenorSearchParams {
  q?: string;
  limit?: number;
  pos?: string | number;
  media_filter?: string;
  mediaFilter?: string;
  contentfilter?: string;
  contentFilter?: string;
  random?: boolean;
  locale?: string;
  client_key?: string;
  clientKey?: string;
  key?: string;
}

export interface TenorFeaturedParams {
  limit?: number;
  pos?: string | number;
  media_filter?: string;
  mediaFilter?: string;
  contentfilter?: string;
  contentFilter?: string;
  locale?: string;
  client_key?: string;
  clientKey?: string;
  key?: string;
}

export interface TenorSearchResponse {
  results: TenorResult[];
  next: string;
}

export interface TenorCategoriesParams {
  locale?: string;
  type?: string;
  client_key?: string;
  clientKey?: string;
  key?: string;
}

export interface TenorCategoryTag {
  searchterm: string;
  path: string;
  image: string;
  name: string;
}

export interface TenorCategoriesResponse {
  locale: string;
  tags: TenorCategoryTag[];
}

export interface TenorAutocompleteParams {
  limit?: number;
  key?: string;
}

export interface TenorAutocompleteResponse {
  results: string[];
}

export interface TenorPostsParams {
  media_filter?: string;
  mediaFilter?: string;
  key?: string;
}

export interface TenorPostsResponse {
  results: TenorResult[];
}

export interface TenorRegisterShareParams {
  id: string;
  q?: string;
  key?: string;
}

export interface RequestOptions {
  signal?: AbortSignal;
  skipCache?: boolean;
  headers?: HeadersInit;
}

export interface GifsClientOptions {
  /** Optional gifs.so API key sent in the `x-api-key` header. */
  apiKey?: string;
  /** Override API base URL (default: `https://gifs.so`). */
  baseUrl?: string;
  /** Custom Fetch API implementation (defaults to `globalThis.fetch`). */
  fetch?: typeof globalThis.fetch;
  /** Per-attempt request timeout in milliseconds (default: `10_000`; `0` disables). */
  timeoutMs?: number;
  /** Number of automatic retries on network errors, timeouts, 429, or 5xx responses (default: `2`). */
  retries?: number;
  /** Base exponential backoff delay in milliseconds (default: `250`). */
  retryDelayMs?: number;
  /** In-memory response cache TTL in milliseconds (default: `0`, disabled). */
  cacheTtlMs?: number;
  /** Maximum number of cached responses kept in memory (default: `200`). */
  maxCacheEntries?: number;
  /** Extra default headers merged into every request. */
  headers?: HeadersInit;
}
