/**
 * Safe external links for the apply handoff. Only absolute http(s) URLs with
 * no embedded credentials are allowed; `javascript:`, `data:`, `file:`, and
 * protocol-relative strings return null and are never rendered as links.
 */
export function safeExternalUrl(
  value: string | null | undefined,
): string | null {
  if (!value) return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;

  return url.toString();
}
