interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlLruCache {
  readonly #ttlMs: number;
  readonly #maxEntries: number;
  readonly #store = new Map<string, CacheEntry<unknown>>();

  constructor(ttlMs: number, maxEntries: number) {
    this.#ttlMs = Math.max(0, ttlMs);
    this.#maxEntries = Math.max(0, Math.floor(maxEntries));
  }

  get enabled(): boolean {
    return this.#ttlMs > 0 && this.#maxEntries > 0;
  }

  get size(): number {
    return this.#store.size;
  }

  get<T>(key: string, now = Date.now()): T | undefined {
    if (!this.enabled) {
      return undefined;
    }
    const entry = this.#store.get(key);
    if (!entry) {
      return undefined;
    }
    if (entry.expiresAt <= now) {
      this.#store.delete(key);
      return undefined;
    }
    // Refresh recency order for LRU eviction.
    this.#store.delete(key);
    this.#store.set(key, entry);
    return entry.value as T;
  }

  set<T>(key: string, value: T, now = Date.now()): void {
    if (!this.enabled) {
      return;
    }
    if (this.#store.has(key)) {
      this.#store.delete(key);
    } else if (this.#store.size >= this.#maxEntries) {
      this.#evictExpired(now);
      while (this.#store.size >= this.#maxEntries) {
        const oldestKey = this.#store.keys().next().value;
        if (oldestKey === undefined) {
          break;
        }
        this.#store.delete(oldestKey);
      }
    }
    this.#store.set(key, {
      value,
      expiresAt: now + this.#ttlMs,
    });
  }

  clear(): void {
    this.#store.clear();
  }

  #evictExpired(now: number): void {
    for (const [key, entry] of this.#store) {
      if (entry.expiresAt <= now) {
        this.#store.delete(key);
      }
    }
  }
}
