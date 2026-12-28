/**
 * Security headers applied by `next.config.ts`.
 *
 * This module intentionally has no server-only imports so the Next config can
 * load it. The CSP uses `'unsafe-inline'` rather than a per-request nonce
 * because this app enables `cacheComponents` (PPR); nonce-based CSP requires
 * every page to render dynamically, which would give up static rendering for
 * the marketing pages. All other directives stay strict.
 */
export type SecurityHeader = { key: string; value: string };

export function contentSecurityPolicy(input: { isDev: boolean }): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${input.isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (!input.isDev) directives.push("upgrade-insecure-requests");

  return directives.join("; ");
}

export function securityHeaders(input: {
  isDev: boolean;
  isProduction: boolean;
}): SecurityHeader[] {
  const headers: SecurityHeader[] = [
    {
      key: "Content-Security-Policy",
      value: contentSecurityPolicy({ isDev: input.isDev }),
    },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin",
    },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];

  if (input.isProduction) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    });
  }

  return headers;
}
