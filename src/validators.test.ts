import { describe, expect, it } from "vitest";
import {
  isGifsSoGifUrl,
  isGifsSoPreviewUrl,
  isGifsSoUrl,
  isGifsSoVideoUrl,
} from "./validators.js";

const HASH = "031079e127788392e8efd1c00256ccc1e715e96b3b38d6d538054a330d0533df";

describe("URL validators", () => {
  it("validates direct gifs.so asset URLs", () => {
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}.gif`)).toBe(true);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}.png`)).toBe(true);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}.webp`)).toBe(true);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}.jpg`)).toBe(true);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}.mp4`)).toBe(true);

    // Reject invalid schemes, hosts, hashes, extensions, query strings, and non-strings.
    expect(isGifsSoUrl(`http://media.gifs.so/assets/${HASH}.gif`)).toBe(false);
    expect(isGifsSoUrl(`https://gifs.so/assets/${HASH}.gif`)).toBe(false);
    expect(isGifsSoUrl(`https://evil.example/assets/${HASH}.gif`)).toBe(false);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH.toUpperCase()}.gif`)).toBe(false);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH.slice(0, 63)}.gif`)).toBe(false);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}a.gif`)).toBe(false);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}.svg`)).toBe(false);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}.gif?foo=bar`)).toBe(false);
    expect(isGifsSoUrl(`https://media.gifs.so/assets/${HASH}.gif#hash`)).toBe(false);
    expect(isGifsSoUrl("")).toBe(false);
    expect(isGifsSoUrl(null)).toBe(false);
    expect(isGifsSoUrl(undefined)).toBe(false);
    expect(isGifsSoUrl(123)).toBe(false);
  });

  it("distinguishes GIF, preview, and MP4 video URLs", () => {
    const gif = `https://media.gifs.so/assets/${HASH}.gif`;
    const png = `https://media.gifs.so/assets/${HASH}.png`;
    const webp = `https://media.gifs.so/assets/${HASH}.webp`;
    const jpg = `https://media.gifs.so/assets/${HASH}.jpg`;
    const mp4 = `https://media.gifs.so/assets/${HASH}.mp4`;

    expect(isGifsSoGifUrl(gif)).toBe(true);
    expect(isGifsSoGifUrl(png)).toBe(false);
    expect(isGifsSoGifUrl(mp4)).toBe(false);

    expect(isGifsSoPreviewUrl(png)).toBe(true);
    expect(isGifsSoPreviewUrl(webp)).toBe(true);
    expect(isGifsSoPreviewUrl(jpg)).toBe(true);
    expect(isGifsSoPreviewUrl(gif)).toBe(false);
    expect(isGifsSoPreviewUrl(mp4)).toBe(false);

    expect(isGifsSoVideoUrl(mp4)).toBe(true);
    expect(isGifsSoVideoUrl(gif)).toBe(false);
    expect(isGifsSoVideoUrl(png)).toBe(false);
  });
});
