import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GifsApiError } from "./errors.js";
import { useGifSearch, type GifsSearchClient } from "./react.js";
import type { GifItem, SearchResponse } from "./types.js";

function makeGif(id: string, title = `GIF ${id}`): GifItem {
  return {
    id,
    title,
    description: null,
    tags: ["cat"],
    sourceUrl: null,
    width: 320,
    height: 240,
    gifUrl: `https://media.gifs.so/assets/${"a".repeat(64)}.gif`,
    mp4Url: `https://media.gifs.so/assets/${"b".repeat(64)}.mp4`,
    thumbnailUrl: `https://media.gifs.so/assets/${"c".repeat(64)}.png`,
  };
}

describe("useGifSearch", () => {
  it("fetches immediately on mount and supports pagination with loadMore()", async () => {
    const search = vi.fn<GifsSearchClient["search"]>(async (params) => {
      if ((params?.offset ?? 0) === 0) {
        return {
          items: [makeGif("1"), makeGif("2")],
          total: 3,
          nextOffset: 2,
          sponsors: [],
        } satisfies SearchResponse;
      }
      return {
        items: [makeGif("2"), makeGif("3")], // Duplicate "2" should be deduplicated
        total: 3,
        nextOffset: null,
      } satisfies SearchResponse;
    });

    const client: GifsSearchClient = { search };
    const { result } = renderHook(() =>
      useGifSearch(client, { query: "cat", limit: 2, debounceMs: 150 }),
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.items.map((g) => g.id)).toEqual(["1", "2"]);
    expect(result.current.total).toBe(3);
    expect(result.current.hasMore).toBe(true);
    expect(search).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.items.map((g) => g.id)).toEqual(["1", "2", "3"]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.nextOffset).toBeNull();
    expect(search).toHaveBeenCalledTimes(2);
  });

  it("debounces query changes and coalesces rapid keystrokes", async () => {
    vi.useFakeTimers();
    try {
      const search = vi.fn<GifsSearchClient["search"]>(async (params) => ({
        items: [makeGif(`q-${params?.query ?? "trending"}`)],
        total: 1,
        nextOffset: null,
      }));
      const client: GifsSearchClient = { search };

      const { result, rerender } = renderHook(
        ({ query }: { query: string }) =>
          useGifSearch(client, { query, debounceMs: 200 }),
        { initialProps: { query: "c" } },
      );

      await act(async () => {
        await Promise.resolve();
      });
      expect(search).toHaveBeenCalledTimes(1);
      expect(result.current.items[0]?.id).toBe("q-c");

      rerender({ query: "ca" });
      await act(async () => {
        vi.advanceTimersByTime(100);
      });
      rerender({ query: "cat" });
      await act(async () => {
        vi.advanceTimersByTime(100);
      });
      // Still debouncing.
      expect(search).toHaveBeenCalledTimes(1);

      await act(async () => {
        vi.advanceTimersByTime(100);
        await Promise.resolve();
      });

      expect(search).toHaveBeenCalledTimes(2);
      expect(search.mock.calls[1]?.[0]).toMatchObject({ query: "cat" });
      expect(result.current.items[0]?.id).toBe("q-cat");
    } finally {
      vi.useRealTimers();
    }
  });

  it("respects enabled: false, refetch() with skipCache, and error states", async () => {
    const search = vi
      .fn<GifsSearchClient["search"]>()
      .mockRejectedValueOnce(new GifsApiError({ status: 429, message: "Rate limit exceeded" }))
      .mockResolvedValueOnce({
        items: [makeGif("fresh")],
        total: 1,
        nextOffset: null,
      });

    const client: GifsSearchClient = { search };

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useGifSearch(client, { query: "dog", enabled, debounceMs: 0 }),
      { initialProps: { enabled: false } },
    );

    expect(result.current.isLoading).toBe(false);
    expect(search).not.toHaveBeenCalled();

    rerender({ enabled: true });

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    expect(result.current.error?.message).toBe("Rate limit exceeded");

    act(() => {
      result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.items).toHaveLength(1);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.items[0]?.id).toBe("fresh");
    expect(search.mock.calls[1]?.[1]).toMatchObject({ skipCache: true });
  });

  it("aborts previous in-flight request and ignores stale responses on category change", async () => {
    let resolveFirst!: (res: SearchResponse) => void;
    let firstSignal: AbortSignal | undefined;

    const search = vi
      .fn<GifsSearchClient["search"]>()
      .mockImplementationOnce((_params, options) => {
        firstSignal = options?.signal;
        return new Promise<SearchResponse>((resolve) => {
          resolveFirst = resolve;
        });
      })
      .mockResolvedValueOnce({
        items: [makeGif("second-winner")],
        total: 1,
        nextOffset: null,
      });

    const client: GifsSearchClient = { search };

    const { result, rerender } = renderHook(
      ({ category }: { category: string }) =>
        useGifSearch(client, { category, debounceMs: 0 }),
      { initialProps: { category: "angry" } },
    );

    rerender({ category: "happy" });
    expect(firstSignal?.aborted).toBe(true);

    await waitFor(() => {
      expect(result.current.items[0]?.id).toBe("second-winner");
    });

    // Resolve stale first response late; it must be ignored.
    await act(async () => {
      resolveFirst({
        items: [makeGif("stale-first")],
        total: 1,
        nextOffset: null,
      });
      await Promise.resolve();
    });

    expect(result.current.items[0]?.id).toBe("second-winner");
  });
});
