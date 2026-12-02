import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic, cookie-only redirects. This runs before rendering and does not
 * touch the database. Every protected layout, page, and server action still
 * calls `requireSession()` so authorization never depends on this file.
 *
 * Only protected pages are redirected here. Sign-in and sign-up check for a
 * real session themselves: redirecting them on cookie presence alone turned a
 * stale cookie into an endless /sign-in <-> /dashboard loop.
 */
const protectedPrefixes = [
  "/dashboard",
  "/profile",
  "/preferences",
  "/jobs",
  "/applications",
  "/settings",
];

function isProtected(pathname: string): boolean {
  return protectedPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSessionCookie = Boolean(getSessionCookie(request));

  if (isProtected(pathname) && !hasSessionCookie) {
    const signIn = new URL("/sign-in", request.url);
    signIn.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(signIn);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/profile/:path*",
    "/preferences/:path*",
    "/jobs/:path*",
    "/applications/:path*",
    "/settings/:path*",
  ],
};
