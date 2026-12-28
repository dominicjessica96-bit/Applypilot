/**
 * Same-origin guard for cookie-authenticated mutation routes.
 *
 * Browsers send `Origin` on cross-site POST requests and `Sec-Fetch-Site` on
 * modern requests. A request that is explicitly cross-site is rejected. Requests
 * with neither header (for example a server-side script) are rejected unless the
 * caller opts into `allowMissingOrigin`, because a cookie-authenticated route
 * should not trust ambient browser context.
 */
export function isSameOriginRequest(
  request: Request,
  allowedOrigins: string[],
  options: { allowMissingOrigin?: boolean } = {},
): boolean {
  const allowed = new Set(
    allowedOrigins
      .map((value) => {
        try {
          return new URL(value).origin;
        } catch {
          return null;
        }
      })
      .filter((value): value is string => Boolean(value)),
  );

  const requestOrigin = new URL(request.url).origin;
  allowed.add(requestOrigin);

  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") return false;

  const origin = request.headers.get("origin");
  if (origin) {
    if (origin === "null") return false;
    try {
      return allowed.has(new URL(origin).origin);
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return allowed.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  if (fetchSite === "same-origin" || fetchSite === "none") return true;

  return options.allowMissingOrigin === true;
}
