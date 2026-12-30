import { revalidateTag } from "next/cache";

import { expireJobs } from "@/lib/repositories/jobs";
import { isCronAuthorised } from "@/lib/security/cron";

/**
 * Vercel Cron and the Netlify scheduled function call this once a day with
 * `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: Request) {
  if (!isCronAuthorised(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const expired = await expireJobs(new Date());

    // The shared catalog is cached with this tag; drop it so closed postings
    // leave the feed on the next visit instead of waiting for the hour to pass.
    revalidateTag("jobs", "max");

    return Response.json({ expired: expired.length });
  } catch (error) {
    console.error(
      "[cron] job expiry failed",
      error instanceof Error ? error.message : error,
    );

    return Response.json({ error: "expiry_failed" }, { status: 500 });
  }
}
