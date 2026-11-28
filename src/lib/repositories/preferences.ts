import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { jobPreferences, type JobPreferences } from "@/lib/db/schema";

export type PreferencesUpdate = Partial<
  Pick<
    typeof jobPreferences.$inferInsert,
    | "titles"
    | "locations"
    | "workModes"
    | "minYears"
    | "maxYears"
    | "authorization"
    | "excludedCompanies"
  >
>;

export async function getPreferences(
  userId: string,
): Promise<JobPreferences | null> {
  const [preferences] = await db
    .select()
    .from(jobPreferences)
    .where(eq(jobPreferences.userId, userId))
    .limit(1);

  return preferences ?? null;
}

export async function upsertPreferences(
  userId: string,
  values: PreferencesUpdate,
): Promise<JobPreferences> {
  const [preferences] = await db
    .insert(jobPreferences)
    .values({ userId, ...values })
    .onConflictDoUpdate({
      target: jobPreferences.userId,
      set: { ...values, updatedAt: new Date() },
    })
    .returning();

  return preferences;
}
