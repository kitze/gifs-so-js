export const GIFS_SO_URL_REGEX =
  /^https:\/\/media\.gifs\.so\/assets\/[a-f0-9]{64}\.(gif|png|webp|jpg|mp4)$/;

export const GIFS_SO_GIF_URL_REGEX =
  /^https:\/\/media\.gifs\.so\/assets\/[a-f0-9]{64}\.gif$/;

export const GIFS_SO_PREVIEW_URL_REGEX =
  /^https:\/\/media\.gifs\.so\/assets\/[a-f0-9]{64}\.(png|webp|jpg)$/;

export const GIFS_SO_VIDEO_URL_REGEX =
  /^https:\/\/media\.gifs\.so\/assets\/[a-f0-9]{64}\.mp4$/;

/** Returns true if `url` is a valid direct gifs.so media asset URL (`.gif`, `.png`, `.webp`, `.jpg`, or `.mp4`). */
export function isGifsSoUrl(url: unknown): url is string {
  return typeof url === "string" && GIFS_SO_URL_REGEX.test(url);
}

/** Returns true if `url` is a valid gifs.so animated GIF asset URL (`.gif`). */
export function isGifsSoGifUrl(url: unknown): url is string {
  return typeof url === "string" && GIFS_SO_GIF_URL_REGEX.test(url);
}

/** Returns true if `url` is a valid gifs.so static preview/thumbnail asset URL (`.png`, `.webp`, or `.jpg`). */
export function isGifsSoPreviewUrl(url: unknown): url is string {
  return typeof url === "string" && GIFS_SO_PREVIEW_URL_REGEX.test(url);
}

/** Returns true if `url` is a valid gifs.so MP4 video asset URL (`.mp4`). */
export function isGifsSoVideoUrl(url: unknown): url is string {
  return typeof url === "string" && GIFS_SO_VIDEO_URL_REGEX.test(url);
}
