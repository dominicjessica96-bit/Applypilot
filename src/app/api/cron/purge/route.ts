import {
  purgeDeletedAccounts,
  sweepExpiredAuditEvents,
} from "@/lib/repositories/accounts";
import { isCronAuthorised } from "@/lib/security/cron";
import { logFailure } from "@/lib/security/log";
import { storageStatus } from "@/lib/storage/blob";

/**
 * Vercel Cron and the Netlify scheduled function call this once a day with
 * `Authorization: Bearer $CRON_SECRET`.
 */
const RETENTION_HOURS = 24;
const AUDIT_RETENTION_DAYS = 365;

export async function GET(request: Request) {
  if (!isCronAuthorised(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  // Deleting the rows without the files would break the retention promise, so
  // the route fails closed until storage is available again.
  if (storageStatus() !== "configured") {
    logFailure(
      "cron.purge",
      "No storage provider is configured; refusing to purge without deleting CV files",
    );

    return Response.json({ error: "storage_not_configured" }, { status: 500 });
  }

  const now = Date.now();
  const cutoff = new Date(now - RETENTION_HOURS * 60 * 60 * 1000);
  const auditCutoff = new Date(
    now - AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );

  try {
    const result = await purgeDeletedAccounts(cutoff);
    const auditEventsDeleted = await sweepExpiredAuditEvents(auditCutoff);

    return Response.json({
      purged: result.purged.length,
      failed: result.failed.length,
      confirmationsSent: result.confirmationsSent,
      auditEventsDeleted,
    });
  } catch (error) {
    logFailure("cron.purge", error);

    return Response.json({ error: "purge_failed" }, { status: 500 });
  }
}
