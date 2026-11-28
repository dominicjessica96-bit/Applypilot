import { and, eq, isNotNull, lte } from "drizzle-orm";

import { db } from "@/lib/db";
import { user } from "@/lib/db/schema";
import { profiles } from "@/lib/db/schema/app";
import { deleteUserObjects } from "@/lib/storage/blob";

export type PurgeResult = {
  purged: string[];
  failed: string[];
};

/**
 * Permanently removes accounts whose soft-delete request is older than the
 * cutoff. Deleting the auth `user` row cascades to profiles, career data, CV
 * rows, preferences, applications, and sessions. Audit events are kept with
 * `user_id` set to null.
 *
 * If storage cleanup fails, the account is left for the next run so we never
 * orphan files in the bucket.
 */
export async function purgeDeletedAccounts(
  olderThan: Date,
): Promise<PurgeResult> {
  const rows = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(
      and(isNotNull(profiles.deletedAt), lte(profiles.deletedAt, olderThan)),
    );

  const purged: string[] = [];
  const failed: string[] = [];

  for (const row of rows) {
    try {
      await deleteUserObjects(row.id);
      await db.delete(user).where(eq(user.id, row.id));
      purged.push(row.id);
    } catch (error) {
      console.error(`[purge] Could not purge ${row.id}`, error);
      failed.push(row.id);
    }
  }

  return { purged, failed };
}
