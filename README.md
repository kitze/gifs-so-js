# gifs-so

Official zero-dependency TypeScript/JavaScript SDK and React hook for the [gifs.so](https://gifs.so) reaction GIF API.

- Zero runtime dependencies (uses native `fetch`)
- Works in Node 18+, Bun, Deno, Cloudflare Workers, and browsers
- Full TypeScript types matching the live `gifs.so` REST API and Tenor v2 compatibility layer
- Built-in timeouts, exponential backoff retries (`Retry-After` aware), optional TTL LRU cache, and auto-pagination
- Optional React hook at `gifs-so/react` (compiled with `"use client";`, optional peer dependency `react >= 18`)

## Install

```bash
npm install gifs-so
# or
pnpm add gifs-so
# or
bun add gifs-so
```

## Quick Start

Anonymous requests work out of the box on public endpoints. Create a free API key at [gifs.so/settings](https://gifs.so/settings) for higher rate limits, usage tracking, and ad-free Pro responses.

```ts
import { createGifsClient } from "gifs-so";

const gifs = createGifsClient({
  apiKey: process.env.GIFS_API_KEY, // optional
  cacheTtlMs: 30_000,               // optional in-memory LRU cache
});

const results = await gifs.search({ query: "cat", limit: 12 });
for (const gif of results.items) {
  console.log(gif.id, gif.title, gif.gifUrl, gif.mp4Url);
}

const single = await gifs.get("16754054616247640902");
const categories = await gifs.categories();
const stats = await gifs.stats();
```

You can also instantiate the class directly with `new GifsClient(options)`.

## Client Options

```ts
import { GifsClient } from "gifs-so";

const client = new GifsClient({
  apiKey: process.env.GIFS_API_KEY, // sent as x-api-key header
  baseUrl: "https://gifs.so",       // override API origin
  fetch: customFetch,               // custom Fetch API implementation
  timeoutMs: 10_000,                // per-attempt timeout (0 disables)
  retries: 2,                       // retries on network errors, timeouts, 429, 5xx
  retryDelayMs: 250,                // base backoff delay in ms
  cacheTtlMs: 0,                    // in-memory GET cache TTL in ms (0 disables)
  maxCacheEntries: 200,             // max LRU cache entries
  headers: { "x-app": "my-app" },   // extra default headers
});
```

Per-request options (`{ signal, skipCache, headers }`) can be passed as the final argument to any method. Call `client.clearCache()` to drop cached entries.

## API Reference

### REST Endpoints

- `client.search({ query?, category?, limit?, offset? }, options?)` -> `Promise<SearchResponse>` (`GET /api/rest/gifs`)
- `client.get(id, options?)` -> `Promise<GifItem>` (`GET /api/rest/gifs/{id}`)
- `client.categories(options?)` -> `Promise<GifCategory[]>` (`GET /api/rest/categories`)
- `client.usage(options?)` -> `Promise<UsageResponse>` (`GET /api/rest/usage`, requires `apiKey`, never cached)
- `client.stats(options?)` -> `Promise<PublicStats>` (`GET /api/public/stats`)
- `client.health(options?)` -> `Promise<HealthResponse>` (`GET /api/health`, never cached)

### Auto-Pagination (`iterateSearch`)

Stream matching GIFs page by page with `for await`:

```ts
for await (const gif of gifs.iterateSearch({
  query: "clapping",
  limit: 24,
  maxItems: 100,
})) {
  console.log(gif.id, gif.mp4Url ?? gif.gifUrl);
}
```

Supports `maxItems`, `maxPages`, `offset`, `category`, and `AbortSignal`.

### Tenor v2 Compatibility Helpers

Drop-in helpers for apps migrating from Tenor v2 (`/v2/*`):

- `client.tenorSearch({ q?, limit?, pos?, media_filter?, contentfilter?, random?, locale?, client_key?, key? })` -> `GET /v2/search`
- `client.tenorFeatured({ limit?, pos?, media_filter?, contentfilter?, locale?, client_key?, key? })` -> `GET /v2/featured`
- `client.tenorCategories({ locale?, type?, client_key?, key? })` -> `GET /v2/categories`
- `client.tenorAutocomplete(q, { limit?, key? }?)` -> `GET /v2/autocomplete`
- `client.tenorSearchSuggestions(q, { limit?, key? }?)` -> `GET /v2/search_suggestions`
- `client.tenorPosts(ids, { media_filter?, key? }?)` -> `GET /v2/posts` (`ids` accepts `string[]` or comma-separated `string`)
- `client.tenorRegisterShare({ id, q?, key? })` -> `POST /v2/registershare`

### Pure Media URL Validators

Validate direct `media.gifs.so` asset URLs (`https://media.gifs.so/assets/<64-hex>.<ext>`) without network calls:

```ts
import {
  isGifsSoUrl,
  isGifsSoGifUrl,
  isGifsSoPreviewUrl,
  isGifsSoVideoUrl,
} from "gifs-so";

isGifsSoUrl(gif.gifUrl);            // .gif, .png, .webp, .jpg, .mp4
isGifsSoGifUrl(gif.gifUrl);         // .gif only
isGifsSoPreviewUrl(gif.thumbnailUrl); // .png, .webp, .jpg
isGifsSoVideoUrl(gif.mp4Url);       // .mp4 only
```

### Error Handling (`GifsApiError`)

Non-2xx responses, timeouts, and exhausted network failures throw `GifsApiError`:

```ts
import { GifsApiError, isGifsApiError } from "gifs-so";

try {
  await gifs.usage();
} catch (err) {
  if (isGifsApiError(err)) {
    console.error(err.status, err.code, err.message, err.retryAfter, err.body);
  }
}
```

## React Hook (`gifs-so/react`)

Import `useGifSearch` from `gifs-so/react` for debounced search, automatic request cancellation, and cursor pagination:

```tsx
"use client";

import { useState } from "react";
import { createGifsClient } from "gifs-so";
import { useGifSearch } from "gifs-so/react";

const gifs = createGifsClient({ cacheTtlMs: 60_000 });

export function GifSearchBox() {
  const [query, setQuery] = useState("cat");
  const { items, isLoading, hasMore, loadMore, error } = useGifSearch(gifs, {
    query,
    limit: 24,
    debounceMs: 200,
  });

  return (
    <div>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      {error && <p>{error.message}</p>}
      {items.map((gif) => (
        <img key={gif.id} src={gif.gifUrl} alt={gif.title} width={gif.width} height={gif.height} />
      ))}
      {hasMore && (
        <button type="button" onClick={() => void loadMore()} disabled={isLoading}>
          Load more
        </button>
      )}
    </div>
  );
}
```

## Framework Integrations

### Next.js App Router

Use `gifs-so` directly in Server Components or Route Handlers (it has no `"use client"` directive and keeps `GIFS_API_KEY` server-side), and use `gifs-so/react` in Client Components pointing at your API proxy or directly at `https://gifs.so`:

```ts
// app/api/gifs/route.ts
import { NextResponse } from "next/server";
import { createGifsClient } from "gifs-so";

const gifs = createGifsClient({ apiKey: process.env.GIFS_API_KEY });

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const data = await gifs.search({
    query: searchParams.get("q") ?? undefined,
    limit: 24,
  });
  return NextResponse.json(data);
}
```

### TanStack Start / TanStack Router

Call `gifs.search()` inside a server function or route `loader`, and use `useGifSearch` for client-side search pickers.

### Laravel + Inertia React

Install the PHP/Laravel SDK (`composer require kitze/gifs-so`) on the backend or call `useGifSearch` directly from your Inertia React pages. Need a ready-made picker UI? Install the shadcn/ui component directly:

```bash
npx shadcn@latest add https://gifs.so/r/gif-picker.json
```

## Documentation, AI Agents, and MCP

- API and SDK Docs: [gifs.so/docs](https://gifs.so/docs)
- Interactive OpenAPI Reference (Scalar): [gifs.so/api/docs](https://gifs.so/api/docs)
- OpenAPI 3.1 JSON Spec: [gifs.so/api/openapi.json](https://gifs.so/api/openapi.json)
- AI Agent and MCP Server Docs: [gifs.so/docs/agents](https://gifs.so/docs/agents)
- Single-File LLM Guide: [gifs.so/llms-full.txt](https://gifs.so/llms-full.txt)
- API Keys and Usage Dashboard: [gifs.so/settings](https://gifs.so/settings)

### Other Official SDKs

- Go: [github.com/kitze/gifs-so-go](https://github.com/kitze/gifs-so-go)
- Rust: [github.com/kitze/gifs-so-rust](https://github.com/kitze/gifs-so-rust)
- PHP and Laravel: [github.com/kitze/gifs-so-php](https://github.com/kitze/gifs-so-php)

## License

MIT (c) 2026 Kitze
