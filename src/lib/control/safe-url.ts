/**
 * Render-time URL guard for user-supplied URLs in page/funnel
 * blocks (image src, video URL, button/link hrefs).
 *
 * Returns the trimmed URL when it parses and uses the http: or
 * https: scheme, and "" otherwise — so `javascript:`, `data:`,
 * protocol-relative (`//host/…`) and malformed values never reach
 * the DOM. This matches (and slightly widens, to http:) the
 * markdown renderer's https-only link rule.
 */
export function safeHttpUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:"
      ? trimmed
      : "";
  } catch {
    return "";
  }
}
