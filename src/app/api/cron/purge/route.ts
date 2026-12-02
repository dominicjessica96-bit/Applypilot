import { purgeDeletedAccounts } from "@/lib/repositories/accounts";
import { storageStatus } from "@/lib/storage/blob";

/** Vercel Cron calls this once a day with `Authorization: Bearer $CRON_SECRET`. */
const RETENTION_HOURS = 24;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;

  // No secret configured means the route stays closed rather than open.
  if (!secret) return false;

  return request.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  if (!authorised(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  // Deleting the rows without the files would break the retention promise, so
  // the route fails closed until storage is available again.
  if (storageStatus() !== "configured") {
    console.error(
      "[cron] BLOB_READ_WRITE_TOKEN is missing; refusing to purge without deleting CV files",
    );

    return Response.json({ error: "storage_not_configured" }, { status: 500 });
  }

  const cutoff = new Date(Date.now() - RETENTION_HOURS * 60 * 60 * 1000);

  try {
    const result = await purgeDeletedAccounts(cutoff);

    return Response.json({
      purged: result.purged.length,
      failed: result.failed.length,
    });
  } catch (error) {
    console.error(
      "[cron] purge failed",
      error instanceof Error ? error.message : error,
    );

    return Response.json({ error: "purge_failed" }, { status: 500 });
  }
}
