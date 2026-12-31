type HostSignals = {
  globalNetlify?: unknown;
  envNetlify?: string;
};

function currentHostSignals(): HostSignals {
  return {
    globalNetlify: (globalThis as { Netlify?: unknown }).Netlify,
    envNetlify: process.env.NETLIFY,
  };
}

/**
 * Netlify standard functions expose a runtime `Netlify` global. The `NETLIFY`
 * environment variable is only set during builds and is retained as a helper
 * fallback.
 */
export function isNetlifyRuntime(
  input: HostSignals = currentHostSignals(),
): boolean {
  return Boolean(input.globalNetlify) || input.envNetlify === "true";
}

/**
 * Picks the client-IP header Better Auth may trust for rate limiting.
 *
 * Vercel overwrites `x-forwarded-for` with the visitor address. Netlify
 * standard functions expose the connecting IP in `x-nf-client-connection-ip`
 * and do not guarantee a single-address `x-forwarded-for`.
 *
 * Never include the Netlify header on other hosts: Better Auth trusts every
 * configured header, so a client could spoof it on Vercel.
 */
export function authIpAddressHeaders(
  input: HostSignals = currentHostSignals(),
): string[] {
  return isNetlifyRuntime(input)
    ? ["x-nf-client-connection-ip"]
    : ["x-forwarded-for"];
}

/**
 * Resolves the client IP for application rate-limit keys using the same
 * host-specific trust rules as Better Auth.
 */
export function clientIpFromHeaders(
  headers: Headers,
  input: HostSignals = currentHostSignals(),
): string {
  if (isNetlifyRuntime(input)) {
    return headers.get("x-nf-client-connection-ip")?.trim() || "unknown";
  }

  const forwarded = headers.get("x-forwarded-for");
  return (
    forwarded?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}
