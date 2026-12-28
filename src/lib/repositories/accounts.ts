import { and, eq, isNotNull, lt, lte } from "drizzle-orm";

import { db } from "@/lib/db";
import { auditEvents, user, verification } from "@/lib/db/schema";
import { applications, jobs, profiles } from "@/lib/db/schema/app";
import { sendAccountDeletedEmail } from "@/lib/email/auth-emails";
import { logFailure } from "@/lib/security/log";
import { deleteUserObjects } from "@/lib/storage/blob";

export type PurgeResult = {
  purged: string[];
  failed: string[];
  confirmationsSent: number;
};

/**
 * Permanently removes accounts whose soft-delete request is older than the
 * cutoff. Deleting the auth `user` row cascades to profiles, career data, CV
 * rows, preferences, applications, and sessions. Audit events are kept with
 * `user_id` set to null.
 *
 * Applications are deleted before the user's pasted jobs so the `restrict`
 * foreign key from applications to jobs never blocks the cascade. Verification
 * tokens keyed by the user's email are removed too, then a best-effort
 * confirmation email is sent.
 *
 * If storage cleanup fails, the account is left for the next run so we never
 * orphan files in the bucket.
 */
export async function purgeDeletedAccounts(
  olderThan: Date,
): Promise<PurgeResult> {
  const rows = await db
    .select({ id: profiles.id, email: user.email, name: user.name })
    .from(profiles)
    .innerJoin(user, eq(profiles.id, user.id))
    .where(
      and(isNotNull(profiles.deletedAt), lte(profiles.deletedAt, olderThan)),
    );

  const purged: string[] = [];
  const failed: string[] = [];
  let confirmationsSent = 0;

  for (const row of rows) {
    try {
      await deleteUserObjects(row.id);

      await db.transaction(async (tx) => {
        // Break the application -> job restrict link before the user cascade
        // removes the pasted jobs this account created.
        await tx.delete(applications).where(eq(applications.userId, row.id));
        await tx.delete(jobs).where(eq(jobs.createdByUserId, row.id));
        await tx.delete(user).where(eq(user.id, row.id));
        await tx
          .delete(verification)
          .where(eq(verification.identifier, row.email));
      });

      purged.push(row.id);

      if (row.email) {
        try {
          const result = await sendAccountDeletedEmail({
            to: row.email,
            name: row.name ?? "",
          });
          if (result.delivered) confirmationsSent += 1;
        } catch (error) {
          // The data is already gone; email failure must not undo the purge.
          logFailure("purge.confirmation_email", error);
        }
      }
    } catch (error) {
      logFailure("purge.account", error);
      failed.push(row.id);
    }
  }

  return { purged, failed, confirmationsSent };
}

/**
 * Retention sweep: security audit rows older than the retention window
 * (12 months) are deleted, matching the privacy notice. Returns the number of
 * removed rows.
 */
export async function sweepExpiredAuditEvents(
  olderThan: Date,
): Promise<number> {
  const deleted = await db
    .delete(auditEvents)
    .where(lt(auditEvents.createdAt, olderThan))
    .returning({ id: auditEvents.id });

  return deleted.length;
}
