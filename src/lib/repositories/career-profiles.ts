import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { careerProfiles, type CareerProfile } from "@/lib/db/schema";

export async function ensureCareerProfile(
  userId: string,
): Promise<CareerProfile> {
  await db
    .insert(careerProfiles)
    .values({ userId })
    .onConflictDoNothing({ target: careerProfiles.userId });

  const profile = await getCareerProfile(userId);

  if (!profile) {
    throw new Error("Career profile could not be created for this account.");
  }

  return profile;
}

export async function getCareerProfile(
  userId: string,
): Promise<CareerProfile | null> {
  const [profile] = await db
    .select()
    .from(careerProfiles)
    .where(eq(careerProfiles.userId, userId))
    .limit(1);

  return profile ?? null;
}
