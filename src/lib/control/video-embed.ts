import { safeHttpUrl } from "./safe-url";

/**
 * What a video block URL resolves to:
 * - "iframe" — a YouTube/Vimeo embed URL, safe to put in an
 *   <iframe src>.
 * - "file"   — a direct .mp4/.webm file, rendered with <video>.
 */
export type VideoEmbed =
  | { kind: "iframe"; src: string }
  | { kind: "file"; src: string };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,}$/;
const VIMEO_ID = /^\d+$/;

function youtubeEmbed(id: string): VideoEmbed | null {
  return YOUTUBE_ID.test(id)
    ? { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${id}` }
    : null;
}

/**
 * Parse a user-pasted video URL into a renderable embed.
 * Supports:
 * - YouTube: youtube.com/watch?v=…, /embed/…, /shorts/…, /live/…,
 *   youtu.be/… (rendered via youtube-nocookie)
 * - Vimeo: vimeo.com/<id>, player.vimeo.com/video/<id>
 * - Direct files: any http(s) URL whose path ends .mp4 / .webm
 * Anything else (including unsafe schemes — see safeHttpUrl)
 * returns null, and the renderers show a placeholder instead.
 */
export function parseVideoEmbed(rawUrl: unknown): VideoEmbed | null {
  const safe = safeHttpUrl(rawUrl);
  if (!safe) return null;

  let url: URL;
  try {
    url = new URL(safe);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  // YouTube — short links carry the id as the only path segment.
  if (host === "youtu.be") {
    return segments.length > 0 ? youtubeEmbed(segments[0]) : null;
  }
  if (
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtube-nocookie.com" ||
    host.endsWith(".youtube-nocookie.com")
  ) {
    if (segments[0] === "watch") {
      const id = url.searchParams.get("v");
      return id ? youtubeEmbed(id) : null;
    }
    if (
      (segments[0] === "embed" ||
        segments[0] === "shorts" ||
        segments[0] === "live" ||
        segments[0] === "v") &&
      segments[1]
    ) {
      return youtubeEmbed(segments[1]);
    }
    return null;
  }

  // Vimeo — the numeric video id is the last path segment on
  // vimeo.com, or follows /video/ on the player host.
  if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
    const id =
      segments[0] === "video" && segments[1]
        ? segments[1]
        : segments[segments.length - 1];
    return id && VIMEO_ID.test(id)
      ? { kind: "iframe", src: `https://player.vimeo.com/video/${id}` }
      : null;
  }

  // Direct media files.
  if (/\.(mp4|webm)$/i.test(url.pathname)) {
    return { kind: "file", src: safe };
  }

  return null;
}
