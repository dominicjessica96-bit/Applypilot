import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { auth } from "@/lib/auth";
import { session, user } from "@/lib/db/schema";
import {
  authIpAddressHeaders,
  clientIpFromHeaders,
} from "@/lib/security/client-ip";
import { resetRateLimits } from "@/lib/security/rate-limit";

import { db, setupTestDatabase } from "./helpers/db";

beforeEach(async () => {
  resetRateLimits();
  await setupTestDatabase();
});

function cookieFrom(headers: Headers): string {
  const raw = headers.getSetCookie();
  const sessionCookie = raw.find((cookie) => cookie.includes("session_token="));
  expect(sessionCookie).toBeTruthy();
  return sessionCookie!.split(";")[0];
}

describe("Better Auth hardening", () => {
  it("configures rate limits, trusted origins, and cookie attributes", () => {
    const options = auth.options;

    expect(options.rateLimit?.enabled).toBe(true);
    expect(options.rateLimit?.customRules?.["/sign-in/email"]).toMatchObject({
      window: 60,
      max: 10,
    });
    expect(options.rateLimit?.customRules?.["/sign-up/email"]).toMatchObject({
      window: 600,
      max: 5,
    });
    expect(options.trustedOrigins).toEqual(
      expect.arrayContaining(["http://localhost:3000"]),
    );
    expect(options.advanced?.defaultCookieAttributes).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    expect(options.advanced?.ipAddress?.ipAddressHeaders).toEqual([
      "x-forwarded-for",
    ]);
  });

  it("trusts the host-specific client IP header for rate limiting", () => {
    expect(authIpAddressHeaders({ globalNetlify: {} })).toEqual([
      "x-nf-client-connection-ip",
    ]);
    expect(authIpAddressHeaders({ envNetlify: "true" })).toEqual([
      "x-nf-client-connection-ip",
    ]);
    expect(authIpAddressHeaders({})).toEqual(["x-forwarded-for"]);
    expect(
      authIpAddressHeaders({ globalNetlify: null, envNetlify: "false" }),
    ).toEqual(["x-forwarded-for"]);
  });

  it("keys request rate limits on the host-specific client IP", () => {
    const headers = new Headers({
      "x-nf-client-connection-ip": "203.0.113.10",
      "x-forwarded-for": "198.51.100.1, 10.0.0.1",
    });

    expect(clientIpFromHeaders(headers, { globalNetlify: {} })).toBe(
      "203.0.113.10",
    );
    expect(clientIpFromHeaders(headers, {})).toBe("198.51.100.1");
    expect(clientIpFromHeaders(new Headers(), { globalNetlify: {} })).toBe(
      "unknown",
    );
  });

  it("sets HttpOnly + SameSite=Lax cookies and rejects expired sessions", async () => {
    const email = "session-expiry@example.test";
    const password = "correct-horse-battery";

    const signUp = await auth.api.signUpEmail({
      body: { name: "Expiry Tester", email, password },
    });

    // Verification is required before sign-in; mark the account verified.
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, signUp.user.id));

    const signIn = await auth.api.signInEmail({
      body: { email, password },
      returnHeaders: true,
    });

    const setCookies = signIn.headers.getSetCookie();
    const rawCookie = setCookies.find((cookie) =>
      cookie.includes("session_token="),
    );
    expect(rawCookie).toBeTruthy();
    expect(rawCookie!.toLowerCase()).toContain("httponly");
    expect(rawCookie!.toLowerCase()).toContain("samesite=lax");

    const cookie = cookieFrom(signIn.headers);
    const active = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(active?.user.email).toBe(email);

    // Expire every session for this user; the cookie must stop working.
    await db
      .update(session)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(session.userId, signUp.user.id));

    const expired = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(expired).toBeNull();
  });

  it("rejects a session whose signature was tampered with", async () => {
    const email = "tamper@example.test";
    const password = "correct-horse-battery";
    const signUp = await auth.api.signUpEmail({
      body: { name: "Tamper Tester", email, password },
    });
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, signUp.user.id));

    const signIn = await auth.api.signInEmail({
      body: { email, password },
      returnHeaders: true,
    });
    const cookie = cookieFrom(signIn.headers);
    const tampered = `${cookie.slice(0, -4)}AAAA`;

    const result = await auth.api.getSession({
      headers: new Headers({ cookie: tampered }),
    });
    expect(result).toBeNull();
  });
});
