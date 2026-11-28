import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic, cookie-only redirects. This runs before rendering and does not
 * touch the database. Every protected layout, page, and server action still
 * calls `requireSession()` so authorization never depends on this file.
 */
const protectedPrefixes = [
  "/dashboard",
  "/profile",
  "/preferences",
  "/jobs",
  "/applications",
  "/settings",
];

const authPages = ["/sign-in", "/sign-up"];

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

  if (authPages.includes(pathname) && hasSessionCookie) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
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
    "/sign-in",
    "/sign-up",
  ],
};
