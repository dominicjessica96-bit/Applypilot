import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { ensureProfile } from "@/lib/repositories/profiles";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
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
