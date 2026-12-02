import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { ensureProfile, getProfile } from "@/lib/repositories/profiles";
import { safeInternalPath } from "@/lib/security/redirect";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/**
 * Keeps a signed-in visitor off the sign-in and sign-up pages.
 *
 * This asks the database, not just the cookie. A stale cookie — after account
 * deletion, a password reset that revoked sessions, or an expired session —
 * used to bounce between /dashboard and /sign-in forever, so the redirect has
 * to depend on a session that actually exists.
 */
export async function redirectIfSignedIn(next?: string): Promise<void> {
  const authSession = await getSession();

  if (!authSession) return;

  const profile = await getProfile(authSession.user.id);

  // A closed account shows the sign-in page until the purge removes it.
  if (profile?.deletedAt) return;

  redirect(safeInternalPath(next));
}

/**
 * The single guard for every protected page and server action.
 * Always returns the session user; never accepts a user id from the client.
 */
export async function requireSession() {
  const authSession = await getSession();

  if (!authSession) {
    redirect("/sign-in");
  }

  const profile = await ensureProfile(authSession.user.id);

  if (profile.deletedAt) {
    redirect("/sign-in?deleted=1");
  }

  return {
    user: authSession.user,
    session: authSession.session,
    profile,
  };
}
