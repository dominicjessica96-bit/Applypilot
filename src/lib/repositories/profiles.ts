import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { profiles, type Profile } from "@/lib/db/schema";

export type ProfileUpdate = Partial<
  Pick<
    typeof profiles.$inferInsert,
    "fullName" | "headline" | "location" | "phone" | "links" | "consentedAt"
  >
>;

/**
 * Creates the profile row on first use. Safe to call on every request.
 * `userId` always comes from the session, never from the client.
 */
export async function ensureProfile(
  userId: string,
  values: ProfileUpdate = {},
): Promise<Profile> {
  await db
    .insert(profiles)
    .values({ id: userId, ...values })
    .onConflictDoNothing({ target: profiles.id });

  const profile = await getProfile(userId);

  if (!profile) {
    throw new Error("Profile could not be created for this account.");
  }

  return profile;
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  return profile ?? null;
}

export async function updateProfile(
  userId: string,
  values: ProfileUpdate,
): Promise<Profile | null> {
  const [profile] = await db
    .update(profiles)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(profiles.id, userId))
    .returning();

  return profile ?? null;
}

/**
 * Soft delete: access is removed immediately, then a scheduled purge removes
 * rows and storage objects within 24 hours.
 */
export async function softDeleteProfile(
  userId: string,
): Promise<Profile | null> {
  const now = new Date();

  const [profile] = await db
    .update(profiles)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(profiles.id, userId))
    .returning();

  return profile ?? null;
}
