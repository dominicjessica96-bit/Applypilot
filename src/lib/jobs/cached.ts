import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import {
  listActiveCatalogJobs,
  type JobWithSource,
} from "@/lib/repositories/jobs";

/**
 * The shared catalog is the same for everyone, so it is cached for an hour and
 * tagged. The nightly expiry cron and the importer revalidate the tag.
 */
export async function getActiveCatalogJobs(): Promise<JobWithSource[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("jobs");

  return listActiveCatalogJobs();
}
