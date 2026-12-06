import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_BASE_URL,
  GifsApiError,
  GifsClient,
  createGifsClient,
  isGifsApiError,
  parseRetryAfter,
  type GifCategory,
  type GifItem,
  type PublicStats,
  type SearchResponse,
  type UsageResponse,
} from "./index.js";

const SAMPLE_GIF: GifItem = {
  id: "16754054616247640902",
  title: "Cat Kitty GIF",
  description: "A gray kitten sits with an intensely grumpy stare.",
  tags: ["cat", "kitten", "angry"],
  sourceUrl: "https://tenor.com/view/cat-kitty-kitten-angry-mad-gif-16754054616247640902",
  width: 281,
  height: 498,
  gifUrl:
    "https://media.gifs.so/assets/031079e127788392e8efd1c00256ccc1e715e96b3b38d6d538054a330d0533df.gif",
  mp4Url:
    "https://media.gifs.so/assets/4b184fa9bf297f5c0bd2e2b906c5a7b15a8d50970631ca8cda4ef31cd6a7246a.mp4",
  thumbnailUrl:
    "https://media.gifs.so/assets/21010a9eba9605a7b9e971e655f44694d662bcd8ae9030c9d0a2afa13a86db48.png",
};

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers,
  });
}

describe("GifsClient", () => {
  it("normalizes baseUrl and keeps apiKey private", () => {
    const client = createGifsClient({
      apiKey: "gifs_secret_123",
      baseUrl: "https://custom.gifs.so///",
    });
    expect(client).toBeInstanceOf(GifsClient);
    expect(client.baseUrl).toBe("https://custom.gifs.so");
    expect(JSON.stringify(client)).not.toContain("gifs_secret_123");
    expect(Object.keys(client)).toEqual([]);

    const defaultClient = new GifsClient();
    expect(defaultClient.baseUrl).toBe(DEFAULT_BASE_URL);
  });

  it("sends x-api-key and custom headers when configured, and omits x-api-key when anonymous", async () => {
    const authedFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ ok: true, service: "gifs.so-laravel-rust" }),
    );
    const authed = new GifsClient({
      apiKey: "  gifs_test_key  ",
      fetch: authedFetch,
      headers: { "x-app-name": "demo-app" },
    });

    await authed.health({ headers: { "x-request-trace": "trace-1" } });

    const [, init] = authedFetch.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(headers.get("x-api-key")).toBe("gifs_test_key");
    expect(headers.get("x-app-name")).toBe("demo-app");
    expect(headers.get("x-request-trace")).toBe("trace-1");
    expect(headers.get("accept")).toBe("application/json");

    const anonFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ ok: true, service: "gifs.so-laravel-rust" }),
    );
    const anon = new GifsClient({ apiKey: "   ", fetch: anonFetch });
    await anon.health();
    const anonHeaders = new Headers(anonFetch.mock.calls[0]![1]?.headers);
    expect(anonHeaders.has("x-api-key")).toBe(false);
  });

  it("wraps REST catalog, usage, stats, and health endpoints with exact query params", async () => {
    const searchPayload: SearchResponse = {
      items: [SAMPLE_GIF],
      total: 10000,
      nextOffset: 12,
      rankingVersion: "catalog",
      sponsors: [
        {
          id: "sp_1",
          name: "OpenTweet",
          description: "Agentic X autopilot.",
          url: "https://opentweet.io",
          imageUrl: "https://media.gifs.so/sponsors/kitze-io/opentweet.png",
          layout: "bold",
          plan: "standard",
          sponsored: true,
          intentMatched: false,
        },
      ],
    };
    const categoriesPayload: GifCategory[] = [
      { id: "angry", name: "angry", count: 1434, cover: SAMPLE_GIF },
    ];
    const usagePayload: UsageResponse = {
      plan: "pro",
      planName: "Pro",
      dayConsumed: 42,
      dayLimit: 10000,
      minuteLimit: 120,
      day: "2026-12-06",
      daily: [
        {
          id: 1,
          user_id: 7,
          day: "2026-12-06",
          transport: "rest",
          operation: "gifs.search",
          requests: 42,
        },
      ],
      buckets: [
        {
          id: 1,
          owner_id: "7",
          api_key_id: 3,
          day: "2026-12-06",
          transport: "rest",
          operation: "gifs.search",
          requests: 42,
        },
      ],
    };
    const statsPayload: PublicStats = {
      totalGifs: 1962033,
      totalCategories: 56,
      rankingVersion: "catalog",
      monthlyVisitors: 13605,
      monthlyPageviews: 14471,
      recentVisitors: 3,
      recentPageviews: 3,
      updatedAt: "2026-12-04T22:05:00Z",
    };

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.startsWith("https://gifs.so/api/rest/gifs?")) {
        return jsonResponse(searchPayload);
      }
      if (url === "https://gifs.so/api/rest/gifs/gif%2F123") {
        return jsonResponse(SAMPLE_GIF);
      }
      if (url === "https://gifs.so/api/rest/categories") {
        return jsonResponse(categoriesPayload);
      }
      if (url === "https://gifs.so/api/rest/usage") {
        return jsonResponse(usagePayload);
      }
      if (url === "https://gifs.so/api/public/stats") {
        return jsonResponse(statsPayload);
      }
      if (url === "https://gifs.so/api/health") {
        return jsonResponse({ ok: true, service: "gifs.so-laravel-rust" });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const client = new GifsClient({ apiKey: "gifs_live_key", fetch: mockFetch });

    const search = await client.search({
      query: " cat ",
      category: "angry",
      limit: 12,
      offset: 0,
    });
    expect(search).toEqual(searchPayload);
    expect(mockFetch.mock.calls[0]![0]).toBe(
      "https://gifs.so/api/rest/gifs?category=angry&limit=12&offset=0&query=cat",
    );

    const gif = await client.get("gif/123");
    expect(gif.id).toBe(SAMPLE_GIF.id);

    const cats = await client.categories();
    expect(cats).toHaveLength(1);
    expect(cats[0]?.name).toBe("angry");

    const usage = await client.usage();
    expect(usage.plan).toBe("pro");
    expect(usage.dayConsumed).toBe(42);
    expect(usage.daily).toHaveLength(1);
    expect(usage.buckets).toHaveLength(1);

    const stats = await client.stats();
    expect(stats.totalGifs).toBe(1962033);

    const health = await client.health();
    expect(health).toEqual({ ok: true, service: "gifs.so-laravel-rust" });
  });

  it("throws GifsApiError 400 when get() is called with an empty id", async () => {
    const client = new GifsClient({ fetch: vi.fn<typeof fetch>() });
    await expect(client.get("   ")).rejects.toMatchObject({
      name: "GifsApiError",
      status: 400,
      code: "invalid_argument",
    });
  });

  it("supports all Tenor v2 compatibility endpoints", async () => {
    const tenorResult = {
      id: SAMPLE_GIF.id,
      title: SAMPLE_GIF.title,
      content_description: SAMPLE_GIF.description,
      content_description_source: "gifs.so",
      created: 0,
      hasaudio: false,
      tags: SAMPLE_GIF.tags,
      flags: [],
      bg_color: "",
      url: `https://gifs.so/g/${SAMPLE_GIF.id}`,
      itemurl: `https://gifs.so/g/${SAMPLE_GIF.id}`,
      media_formats: {
        gif: {
          url: SAMPLE_GIF.gifUrl,
          duration: 0,
          preview: "",
          dims: [281, 498],
          size: 0,
        },
      },
    };

    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.startsWith("https://gifs.so/v2/search?")) {
        return jsonResponse({ results: [tenorResult], next: "20" });
      }
      if (url.startsWith("https://gifs.so/v2/featured?")) {
        return jsonResponse({ results: [tenorResult], next: "10" });
      }
      if (url.startsWith("https://gifs.so/v2/categories")) {
        return jsonResponse({
          locale: "en_US",
          tags: [
            {
              searchterm: "angry",
              path: "/v2/search?q=angry&locale=en_US",
              image: SAMPLE_GIF.gifUrl,
              name: "#angry",
            },
          ],
        });
      }
      if (url.startsWith("https://gifs.so/v2/autocomplete?")) {
        return jsonResponse({ results: ["cat", "cats"] });
      }
      if (url.startsWith("https://gifs.so/v2/search_suggestions?")) {
        return jsonResponse({ results: ["cat typing"] });
      }
      if (url.startsWith("https://gifs.so/v2/posts?")) {
        return jsonResponse({ results: [tenorResult] });
      }
      if (url.startsWith("https://gifs.so/v2/registershare?")) {
        expect(init?.method).toBe("POST");
        return jsonResponse({});
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const client = new GifsClient({ fetch: mockFetch });

    const search = await client.tenorSearch({
      q: "cat",
      limit: 20,
      pos: 0,
      mediaFilter: "gif,mp4",
      random: true,
    });
    expect(search.results).toHaveLength(1);
    expect(search.next).toBe("20");
    expect(mockFetch.mock.calls[0]![0]).toBe(
      "https://gifs.so/v2/search?limit=20&media_filter=gif%2Cmp4&pos=0&q=cat&random=true",
    );

    const featured = await client.tenorFeatured({ limit: 10, pos: "0" });
    expect(featured.next).toBe("10");

    const cats = await client.tenorCategories({ locale: "en_US" });
    expect(cats.tags[0]?.searchterm).toBe("angry");

    const ac = await client.tenorAutocomplete("cat", { limit: 5 });
    expect(ac.results).toEqual(["cat", "cats"]);
    expect(mockFetch.mock.calls[3]![0]).toBe(
      "https://gifs.so/v2/autocomplete?limit=5&q=cat",
    );

    const suggestions = await client.tenorSearchSuggestions("cat", { limit: 3 });
    expect(suggestions.results).toEqual(["cat typing"]);

    const posts = await client.tenorPosts([" 123 ", "456", ""], { mediaFilter: "gif" });
    expect(posts.results).toHaveLength(1);
    expect(mockFetch.mock.calls[5]![0]).toBe(
      "https://gifs.so/v2/posts?ids=123%2C456&media_filter=gif",
    );

    const emptyPosts = await client.tenorPosts([]);
    expect(emptyPosts).toEqual({ results: [] });

    const share = await client.tenorRegisterShare({ id: "123", q: "cat" });
    expect(share).toEqual({});
  });

  it("throws typed GifsApiError with status, code, message, retryAfter, and body", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: "Rate limit exceeded", upgradeUrl: "https://gifs.so/pricing" },
          { status: 429, headers: { "retry-after": "42" } },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({ message: "Not Found" }, { status: 404 }),
      )
      .mockResolvedValueOnce(
        new Response("Bad Gateway", { status: 502, statusText: "Bad Gateway" }),
      );

    const client = new GifsClient({ fetch: mockFetch, retries: 0 });

    try {
      await client.search({ query: "cat" });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(isGifsApiError(err)).toBe(true);
      if (isGifsApiError(err)) {
        expect(err.status).toBe(429);
        expect(err.code).toBe("rate_limited");
        expect(err.message).toBe("Rate limit exceeded");
        expect(err.retryAfter).toBe(42);
        expect(err.body).toEqual({
          error: "Rate limit exceeded",
          upgradeUrl: "https://gifs.so/pricing",
        });
      }
    }

    await expect(client.get("missing")).rejects.toMatchObject({
      status: 404,
      code: "not_found",
      message: "Not Found",
      retryAfter: null,
    });

    await expect(client.stats()).rejects.toMatchObject({
      status: 502,
      code: "server_error",
      message: "Bad Gateway",
      body: "Bad Gateway",
    });
  });

  it("parses numeric and HTTP-date Retry-After headers", () => {
    const now = Date.UTC(2026, 11, 6, 14, 0, 0);
    expect(parseRetryAfter("15", now)).toBe(15);
    expect(parseRetryAfter("0", now)).toBe(0);
    expect(parseRetryAfter("Sun, 06 Dec 2026 14:00:30 GMT", now)).toBe(30);
    expect(parseRetryAfter("invalid", now)).toBeNull();
    expect(parseRetryAfter(null, now)).toBeNull();
  });

  it("retries 5xx, 429, and network errors, but does not retry 401/404", async () => {
    const retryFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(
        jsonResponse({ error: "Rate limit exceeded" }, { status: 429, headers: { "retry-after": "0" } }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true, service: "gifs.so-laravel-rust" }));

    const client = new GifsClient({
      fetch: retryFetch,
      retries: 2,
      retryDelayMs: 1,
    });

    const health = await client.health();
    expect(health.ok).toBe(true);
    expect(retryFetch).toHaveBeenCalledTimes(3);

    const noRetryFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ message: "Unauthorized" }, { status: 401 }));
    const noRetryClient = new GifsClient({
      fetch: noRetryFetch,
      retries: 3,
      retryDelayMs: 1,
    });

    await expect(noRetryClient.usage()).rejects.toMatchObject({
      status: 401,
      code: "unauthorized",
    });
    expect(noRetryFetch).toHaveBeenCalledTimes(1);
  });

  it("aborts timed-out requests and throws GifsApiError with code 'timeout'", async () => {
    const hangingFetch = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    });

    const client = new GifsClient({
      fetch: hangingFetch,
      timeoutMs: 25,
      retries: 0,
    });

    await expect(client.stats()).rejects.toMatchObject({
      name: "GifsApiError",
      status: 408,
      code: "timeout",
    });
  });

  it("does not retry when caller AbortSignal is aborted", async () => {
    const external = new AbortController();
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Caller aborted");
          err.name = "AbortError";
          reject(err);
        });
        external.abort();
      });
    });

    const client = new GifsClient({
      fetch: fetchMock,
      retries: 3,
      retryDelayMs: 1,
    });

    await expect(client.search({ query: "cat" }, { signal: external.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("caches GET catalog endpoints with TTL and LRU eviction, while bypassing usage and health", async () => {
    vi.useFakeTimers();
    try {
      let counter = 0;
      const mockFetch = vi.fn<typeof fetch>(async (input) => {
        counter += 1;
        const url = String(input);
        if (url.includes("/api/rest/usage")) {
          return jsonResponse({
            plan: "free",
            dayConsumed: counter,
            dayLimit: 300,
            minuteLimit: 30,
          });
        }
        if (url.includes("/api/health")) {
          return jsonResponse({ ok: true, service: `s-${counter}` });
        }
        return jsonResponse({
          items: [{ ...SAMPLE_GIF, id: `gif-${counter}` }],
          total: 1,
          nextOffset: null,
        });
      });

      const client = new GifsClient({
        fetch: mockFetch,
        cacheTtlMs: 1000,
        maxCacheEntries: 2,
      });

      const first = await client.search({ query: "a" });
      const cached = await client.search({ query: "a" });
      expect(cached).toEqual(first);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // Fill cache to 2 entries: "a" and "b", then refresh "a" so "b" is LRU.
      await client.search({ query: "b" });
      await client.search({ query: "a" });
      await client.search({ query: "c" }); // Evicts "b"
      expect(mockFetch).toHaveBeenCalledTimes(3);

      // "a" is still cached, "b" was evicted.
      await client.search({ query: "a" });
      expect(mockFetch).toHaveBeenCalledTimes(3);
      await client.search({ query: "b" });
      expect(mockFetch).toHaveBeenCalledTimes(4);

      // skipCache bypasses cache.
      await client.search({ query: "b" }, { skipCache: true });
      expect(mockFetch).toHaveBeenCalledTimes(5);

      // Advance past TTL -> cache expires.
      vi.advanceTimersByTime(1500);
      await client.search({ query: "b" });
      expect(mockFetch).toHaveBeenCalledTimes(6);

      // clearCache() drops cached values.
      client.clearCache();
      await client.search({ query: "b" });
      expect(mockFetch).toHaveBeenCalledTimes(7);

      // usage() and health() are never cached.
      const u1 = await client.usage();
      const u2 = await client.usage();
      expect(u2.dayConsumed).toBeGreaterThan(u1.dayConsumed);

      const h1 = await client.health();
      const h2 = await client.health();
      expect(h1.service).not.toBe(h2.service);
    } finally {
      vi.useRealTimers();
    }
  });

  it("auto-paginates with iterateSearch and respects maxItems, maxPages, and loop guards", async () => {
    const pages: Record<string, SearchResponse> = {
      "0": {
        items: [
          { ...SAMPLE_GIF, id: "1" },
          { ...SAMPLE_GIF, id: "2" },
        ],
        total: 5,
        nextOffset: 2,
      },
      "2": {
        items: [
          { ...SAMPLE_GIF, id: "3" },
          { ...SAMPLE_GIF, id: "4" },
        ],
        total: 5,
        nextOffset: 4,
      },
      "4": {
        items: [{ ...SAMPLE_GIF, id: "5" }],
        total: 5,
        nextOffset: null,
      },
    };

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      const offset = url.searchParams.get("offset") ?? "0";
      return jsonResponse(pages[offset] ?? { items: [], total: 5, nextOffset: null });
    });

    const client = new GifsClient({ fetch: mockFetch });

    const all: string[] = [];
    for await (const gif of client.iterateSearch({ query: "cat", limit: 2 })) {
      all.push(gif.id);
    }
    expect(all).toEqual(["1", "2", "3", "4", "5"]);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    mockFetch.mockClear();
    const limited: string[] = [];
    for await (const gif of client.iterateSearch({ query: "cat", limit: 2, maxItems: 3 })) {
      limited.push(gif.id);
    }
    expect(limited).toEqual(["1", "2", "3"]);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    mockFetch.mockClear();
    const onePage: string[] = [];
    for await (const gif of client.iterateSearch({ query: "cat", limit: 2, maxPages: 1 })) {
      onePage.push(gif.id);
    }
    expect(onePage).toEqual(["1", "2"]);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Loop guard when server returns a non-advancing nextOffset.
    const stuckFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        items: [{ ...SAMPLE_GIF, id: "loop-1" }],
        total: 10,
        nextOffset: 0,
      }),
    );
    const stuckClient = new GifsClient({ fetch: stuckFetch });
    const stuckIds: string[] = [];
    for await (const gif of stuckClient.iterateSearch({ query: "cat" })) {
      stuckIds.push(gif.id);
    }
    expect(stuckIds).toEqual(["loop-1"]);
    expect(stuckFetch).toHaveBeenCalledTimes(1);
  });

  it("preserves GifsApiError instanceof checks", () => {
    const err = new GifsApiError({ status: 404, message: "Missing" });
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(GifsApiError);
    expect(err.code).toBe("not_found");
  });
});
