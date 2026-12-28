import { describe, expect, it } from "vitest";

import { contentSecurityPolicy, securityHeaders } from "@/lib/security/headers";
import { redactForLog } from "@/lib/security/log";
import { isSameOriginRequest } from "@/lib/security/origin";

describe("security headers", () => {
  it("builds a strict production CSP without unsafe-eval", () => {
    const csp = contentSecurityPolicy({ isDev: false });

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("allows eval only in development and skips HSTS outside production", () => {
    const devCsp = contentSecurityPolicy({ isDev: true });
    expect(devCsp).toContain("'unsafe-eval'");
    expect(devCsp).not.toContain("upgrade-insecure-requests");

    const devHeaders = securityHeaders({ isDev: true, isProduction: false });
    expect(devHeaders.some((h) => h.key === "Strict-Transport-Security")).toBe(
      false,
    );
  });

  it("sets the expected baseline headers in production", () => {
    const headers = securityHeaders({ isDev: false, isProduction: true });
    const map = Object.fromEntries(headers.map((h) => [h.key, h.value]));

    expect(map["X-Content-Type-Options"]).toBe("nosniff");
    expect(map["X-Frame-Options"]).toBe("DENY");
    expect(map["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(map["Permissions-Policy"]).toContain("camera=()");
    expect(map["Strict-Transport-Security"]).toContain("max-age=");
    expect(map["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });
});

describe("same-origin guard", () => {
  const allowed = ["https://applypilot.test"];

  function request(headers: Record<string, string>): Request {
    return new Request("https://applypilot.test/api/export", {
      method: "POST",
      headers,
    });
  }

  it("allows a matching Origin header", () => {
    expect(
      isSameOriginRequest(
        request({ origin: "https://applypilot.test" }),
        allowed,
      ),
    ).toBe(true);
  });

  it("rejects a different Origin header", () => {
    expect(
      isSameOriginRequest(
        request({
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
        }),
        allowed,
      ),
    ).toBe(false);
  });

  it("rejects a null or malformed Origin", () => {
    expect(isSameOriginRequest(request({ origin: "null" }), allowed)).toBe(
      false,
    );
    expect(isSameOriginRequest(request({ origin: "not a url" }), allowed)).toBe(
      false,
    );
  });

  it("rejects cross-site fetch metadata even without Origin", () => {
    expect(
      isSameOriginRequest(
        request({
          "sec-fetch-site": "cross-site",
          referer: "https://applypilot.test/",
        }),
        allowed,
      ),
    ).toBe(false);
  });

  it("falls back to Referer when Origin is absent", () => {
    expect(
      isSameOriginRequest(
        request({ referer: "https://applypilot.test/settings" }),
        allowed,
      ),
    ).toBe(true);
  });

  it("rejects missing browser headers unless explicitly allowed", () => {
    expect(isSameOriginRequest(request({}), allowed)).toBe(false);
    expect(
      isSameOriginRequest(request({}), allowed, { allowMissingOrigin: true }),
    ).toBe(true);
  });
});

describe("log redaction", () => {
  it("redacts emails, bearer tokens, provider keys, and IPs", () => {
    const value = redactForLog(
      "failed for ada@example.test Authorization: Bearer abc.def.ghi key sk_live_1234567890abcdef123456 ip 203.0.113.9",
    );

    expect(value).not.toContain("ada@example.test");
    expect(value).not.toContain("Bearer");
    expect(value).not.toContain("sk_live_");
    expect(value).not.toContain("203.0.113.9");
    expect(value).toContain("[redacted]");
  });

  it("redacts env-style secret assignments and keeps errors single-line", () => {
    const error = new Error(
      "BLOB_READ_WRITE_TOKEN=vercel_blob_rw_secret\nstack line",
    );
    const value = redactForLog(error);

    expect(value).not.toContain("vercel_blob_rw_secret");
    expect(value).not.toContain("\n");
    expect(value.length).toBeLessThanOrEqual(301);
  });

  it("serialises objects safely", () => {
    expect(redactForLog({ ok: true })).toBe('{"ok":true}');
  });
});
