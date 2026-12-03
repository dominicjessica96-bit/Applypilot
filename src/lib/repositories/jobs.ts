import {
  and,
  desc,
  eq,
  getTableColumns,
  isNotNull,
  isNull,
  lte,
  sql,
} from "drizzle-orm";

import { db } from "@/lib/db";
import { applications, jobs, jobSources, type Job } from "@/lib/db/schema";
import {
  contentHash,
  makeDedupeKey,
  makePastedDedupeKey,
} from "@/lib/jobs/normalize";
import type { WorkMode } from "@/lib/jobs/types";

import { createApplication } from "./applications";

const jobColumns = getTableColumns(jobs);

export type JobWithSource = Job & {
  sourceName: string | null;
  sourceTermsUrl: string | null;
};

export type SavedJob = JobWithSource & {
  applicationId: string;
  savedAt: Date;
};

export type ImportedJobInput = {
  title: string;
  company: string;
  sourceUrl: string;
  location: string | null;
  workMode: WorkMode | null;
  employmentType: string | null;
  seniority: string | null;
  descriptionText: string | null;
  sourceName: string;
  sourceTermsUrl: string | null;
  postedAt: Date | null;
  expiresAt: Date | null;
};

function withSource() {
  return db
    .select({
      ...jobColumns,
      sourceName: jobSources.name,
      sourceTermsUrl: jobSources.termsUrl,
    })
    .from(jobs)
    .leftJoin(jobSources, eq(jobs.sourceId, jobSources.id));
}

/** The shared catalog: imported jobs only, never someone's private paste. */
export async function listActiveCatalogJobs(): Promise<JobWithSource[]> {
  return withSource()
    .where(and(eq(jobs.status, "active"), isNull(jobs.createdByUserId)))
    .orderBy(sql`${jobs.postedAt} desc nulls last`, desc(jobs.fetchedAt));
}

export async function listPastedJobs(userId: string): Promise<JobWithSource[]> {
  return withSource()
    .where(and(eq(jobs.createdByUserId, userId), eq(jobs.status, "active")))
    .orderBy(desc(jobs.fetchedAt));
}

export async function getJobForUser(
  userId: string,
  jobId: string,
): Promise<JobWithSource | null> {
  const [job] = await withSource().where(eq(jobs.id, jobId)).limit(1);

  if (!job) return null;
  if (job.createdByUserId !== null && job.createdByUserId !== userId) {
    return null;
  }

  return job;
}

export async function listSavedJobs(userId: string): Promise<SavedJob[]> {
  return db
    .select({
      ...jobColumns,
      sourceName: jobSources.name,
      sourceTermsUrl: jobSources.termsUrl,
      applicationId: applications.id,
      savedAt: applications.updatedAt,
    })
    .from(applications)
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .leftJoin(jobSources, eq(jobs.sourceId, jobSources.id))
    .where(
      and(eq(applications.userId, userId), eq(applications.status, "saved")),
    )
    .orderBy(desc(applications.updatedAt));
}

export async function getSavedJobIds(userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ jobId: applications.jobId })
    .from(applications)
    .where(
      and(eq(applications.userId, userId), eq(applications.status, "saved")),
    );

  return new Set(rows.map((row) => row.jobId));
}

/**
 * Saves a job by creating the application row that will later hold its status.
 * The job must be visible to this user; a private paste from someone else is
 * rejected here as well as in the page.
 */
export async function saveJobForUser(
  userId: string,
  jobId: string,
): Promise<boolean> {
  const job = await getJobForUser(userId, jobId);

  if (!job) return false;

  await createApplication(userId, jobId);
  return true;
}

/** Removes a saved job only while it is still in the "saved" state. */
export async function removeSavedJob(
  userId: string,
  jobId: string,
): Promise<boolean> {
  const removed = await db
    .delete(applications)
    .where(
      and(
        eq(applications.userId, userId),
        eq(applications.jobId, jobId),
        eq(applications.status, "saved"),
      ),
    )
    .returning({ id: applications.id });

  return removed.length > 0;
}

export async function expireJobs(
  now = new Date(),
): Promise<Array<{ id: string }>> {
  return db
    .update(jobs)
    .set({ status: "expired" })
    .where(
      and(
        eq(jobs.status, "active"),
        isNotNull(jobs.expiresAt),
        lte(jobs.expiresAt, now),
      ),
    )
    .returning({ id: jobs.id });
}

export async function upsertJobSource(input: {
  name: string;
  type: "manual" | "api";
  termsUrl: string | null;
}): Promise<string> {
  const [source] = await db
    .insert(jobSources)
    .values({
      name: input.name,
      type: input.type,
      termsUrl: input.termsUrl,
      active: true,
    })
    .onConflictDoUpdate({
      target: jobSources.name,
      set: {
        type: input.type,
        termsUrl: input.termsUrl,
        active: true,
      },
    })
    .returning({ id: jobSources.id });

  return source.id;
}

const DEFAULT_LISTING_DAYS = 30;

/**
 * Idempotent upsert by dedupe key. Re-running an import updates the stored
 * description and dates without creating a second row or changing its id.
 */
export async function upsertImportedJob(
  input: ImportedJobInput,
): Promise<{ status: "created" | "updated"; id: string }> {
  const sourceId = await upsertJobSource({
    name: input.sourceName,
    type: "api",
    termsUrl: input.sourceTermsUrl,
  });

  const now = new Date();
  const dedupeKey = makeDedupeKey({
    company: input.company,
    title: input.title,
    sourceUrl: input.sourceUrl,
  });

  const [existing] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(eq(jobs.dedupeKey, dedupeKey))
    .limit(1);

  const values = {
    sourceId,
    sourceUrl: input.sourceUrl,
    title: input.title,
    company: input.company,
    location: input.location,
    workMode: input.workMode,
    employmentType: input.employmentType,
    seniority: input.seniority,
    descriptionText: input.descriptionText,
    contentHash: contentHash(input.descriptionText),
    postedAt: input.postedAt ?? now,
    fetchedAt: now,
    expiresAt:
      input.expiresAt ??
      new Date(now.getTime() + DEFAULT_LISTING_DAYS * 24 * 60 * 60 * 1000),
    status: "active" as const,
    createdByUserId: null,
  };

  if (existing) {
    await db.update(jobs).set(values).where(eq(jobs.id, existing.id));
    return { status: "updated", id: existing.id };
  }

  const [created] = await db
    .insert(jobs)
    .values({ ...values, dedupeKey })
    .returning({ id: jobs.id });

  return { status: "created", id: created.id };
}

/**
 * Stores a job the person pasted themselves. It is scoped to them and never
 * appears in the shared catalog.
 */
export async function upsertPastedJob(
  userId: string,
  input: {
    title: string;
    company: string;
    location: string | null;
    sourceUrl: string;
    workMode: WorkMode | null;
    descriptionText: string;
  },
): Promise<{ status: "created" | "updated"; id: string }> {
  const now = new Date();
  const dedupeKey = makePastedDedupeKey(userId, {
    company: input.company,
    title: input.title,
    sourceUrl: input.sourceUrl,
  });

  const [existing] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(eq(jobs.dedupeKey, dedupeKey))
    .limit(1);

  const values = {
    sourceId: null,
    sourceUrl: input.sourceUrl,
    title: input.title,
    company: input.company,
    location: input.location,
    workMode: input.workMode,
    employmentType: null,
    seniority: null,
    descriptionText: input.descriptionText,
    contentHash: contentHash(input.descriptionText),
    postedAt: now,
    fetchedAt: now,
    expiresAt: new Date(
      now.getTime() + DEFAULT_LISTING_DAYS * 24 * 60 * 60 * 1000,
    ),
    status: "active" as const,
    createdByUserId: userId,
  };

  if (existing) {
    await db.update(jobs).set(values).where(eq(jobs.id, existing.id));
    return { status: "updated", id: existing.id };
  }

  const [created] = await db
    .insert(jobs)
    .values({ ...values, dedupeKey })
    .returning({ id: jobs.id });

  return { status: "created", id: created.id };
}
