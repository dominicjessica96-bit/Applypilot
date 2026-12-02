/**
 * Only ever redirect to a path inside this app. A `next` value comes from a
 * query string, so it must not be able to send someone to another site.
 */
export function safeInternalPath(
  value: string | undefined,
  fallback = "/dashboard",
): string {
  if (!value) return fallback;
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//")) return fallback;

  // Browsers treat these as a host, and some servers normalise them away.
  if (value.includes("\\")) return fallback;

  return value;
}
