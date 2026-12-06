import { useCallback, useEffect, useRef, useState } from "react";
import type {
  GifItem,
  RequestOptions,
  SearchParams,
  SearchResponse,
  SponsorCard,
} from "./types.js";

export interface GifsSearchClient {
  search(params?: SearchParams, options?: RequestOptions): Promise<SearchResponse>;
}

export interface UseGifSearchOptions {
  /** Free-text search query. */
  query?: string;
  /** Optional curated reaction category slug. */
  category?: string;
  /** Number of GIFs to fetch per page. */
  limit?: number;
  /** Initial pagination offset (default: `0`). */
  offset?: number;
  /** Debounce delay for query changes in milliseconds (default: `200`). */
  debounceMs?: number;
  /** Set `false` to pause fetching (default: `true`). */
  enabled?: boolean;
}

export interface UseGifSearchResult {
  items: GifItem[];
  sponsors: SponsorCard[];
  total: number;
  nextOffset: number | null;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: Error | null;
  loadMore: () => Promise<void>;
  refetch: () => void;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

/**
 * React hook for debounced GIF search and pagination against `gifs.so`.
 */
export function useGifSearch(
  client: GifsSearchClient,
  options: UseGifSearchOptions = {},
): UseGifSearchResult {
  const {
    query = "",
    category,
    limit,
    offset = 0,
    debounceMs = 200,
    enabled = true,
  } = options;

  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [items, setItems] = useState<GifItem[]>([]);
  const [sponsors, setSponsors] = useState<SponsorCard[]>([]);
  const [total, setTotal] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(enabled);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const requestIdRef = useRef(0);
  const loadMoreControllerRef = useRef<AbortController | null>(null);
  const skipCacheNextRef = useRef(false);

  useEffect(() => {
    if (query === debouncedQuery) {
      return;
    }
    if (debounceMs <= 0) {
      setDebouncedQuery(query);
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [query, debouncedQuery, debounceMs]);

  useEffect(() => {
    loadMoreControllerRef.current?.abort();
    loadMoreControllerRef.current = null;
    setIsLoadingMore(false);

    if (!enabled) {
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    const requestId = ++requestIdRef.current;
    const skipCache = skipCacheNextRef.current;
    skipCacheNextRef.current = false;

    setIsLoading(true);
    setError(null);

    client
      .search(
        {
          query: debouncedQuery.trim() || undefined,
          category: category?.trim() || undefined,
          limit,
          offset,
        },
        { signal: controller.signal, skipCache },
      )
      .then((response) => {
        if (controller.signal.aborted || requestIdRef.current !== requestId) {
          return;
        }
        setItems(response.items);
        setSponsors(response.sponsors ?? []);
        setTotal(response.total);
        setNextOffset(response.nextOffset ?? null);
        setError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || requestIdRef.current !== requestId || isAbortError(err)) {
          return;
        }
        setError(err instanceof Error ? err : new Error(String(err)));
      })
      .finally(() => {
        if (!controller.signal.aborted && requestIdRef.current === requestId) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [client, debouncedQuery, category, limit, offset, enabled, reloadToken]);

  useEffect(() => {
    return () => {
      loadMoreControllerRef.current?.abort();
    };
  }, []);

  const loadMore = useCallback(async () => {
    if (!enabled || isLoading || isLoadingMore || nextOffset === null) {
      return;
    }

    loadMoreControllerRef.current?.abort();
    const controller = new AbortController();
    loadMoreControllerRef.current = controller;
    const activeRequestId = requestIdRef.current;

    setIsLoadingMore(true);
    setError(null);

    try {
      const response = await client.search(
        {
          query: debouncedQuery.trim() || undefined,
          category: category?.trim() || undefined,
          limit,
          offset: nextOffset,
        },
        { signal: controller.signal },
      );

      if (controller.signal.aborted || requestIdRef.current !== activeRequestId) {
        return;
      }

      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const merged = [...prev];
        for (const item of response.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      if (response.sponsors) {
        setSponsors(response.sponsors);
      }
      setTotal(response.total);
      setNextOffset(response.nextOffset ?? null);
    } catch (err: unknown) {
      if (controller.signal.aborted || requestIdRef.current !== activeRequestId || isAbortError(err)) {
        return;
      }
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      if (loadMoreControllerRef.current === controller) {
        loadMoreControllerRef.current = null;
      }
      if (!controller.signal.aborted && requestIdRef.current === activeRequestId) {
        setIsLoadingMore(false);
      }
    }
  }, [client, debouncedQuery, category, limit, enabled, isLoading, isLoadingMore, nextOffset]);

  const refetch = useCallback(() => {
    skipCacheNextRef.current = true;
    setReloadToken((token) => token + 1);
  }, []);

  return {
    items,
    sponsors,
    total,
    nextOffset,
    hasMore: nextOffset !== null,
    isLoading,
    isLoadingMore,
    error,
    loadMore,
    refetch,
  };
}
