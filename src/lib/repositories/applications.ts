import { and, desc, eq, getTableColumns, sql } from "drizzle-orm";

import { allowedNextStatuses } from "@/lib/applications/status";
import { db } from "@/lib/db";
import {
  applicationArtifacts,
  applications,
  jobs,
  type Application,
  type ApplicationStatus,
} from "@/lib/db/schema";

import { recordAuditEvent } from "./audit";

export class InvalidStatusTransitionError extends Error {
  constructor(from: ApplicationStatus, to: ApplicationStatus) {
    super(`An application cannot move from "${from}" to "${to}".`);
    this.name = "InvalidStatusTransitionError";
  }
}

export type ApplicationListItem = Application & {
  jobTitle: string;
  jobCompany: string;
  jobLocation: string | null;
  jobSourceUrl: string;
  artifactCount: number;
};

export async function listApplications(userId: string): Promise<Application[]> {
  return db
    .select()
    .from(applications)
    .where(eq(applications.userId, userId))
    .orderBy(desc(applications.updatedAt));
}

/** Applications with the job they target and how many artifact revisions exist. */
export async function listApplicationsWithJob(
  userId: string,
): Promise<ApplicationListItem[]> {
  const rows = await db
    .select({
      ...getTableColumns(applications),
      jobTitle: jobs.title,
      jobCompany: jobs.company,
      jobLocation: jobs.location,
      jobSourceUrl: jobs.sourceUrl,
    })
    .from(applications)
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(eq(applications.userId, userId))
    .orderBy(desc(applications.updatedAt));

  const countRows = await db
    .select({
      applicationId: applicationArtifacts.applicationId,
      total: sql<number>`count(*)::int`,
    })
    .from(applicationArtifacts)
    .innerJoin(
      applications,
      eq(applicationArtifacts.applicationId, applications.id),
    )
    .where(eq(applications.userId, userId))
    .groupBy(applicationArtifacts.applicationId);

  const counts = new Map(
    countRows.map((row) => [row.applicationId, Number(row.total)]),
  );

  return rows.map((row) => ({
    ...row,
    artifactCount: counts.get(row.id) ?? 0,
  }));
}

export async function getApplication(
  userId: string,
  applicationId: string,
): Promise<Application | null> {
  const [application] = await db
    .select()
    .from(applications)
    .where(
      and(eq(applications.userId, userId), eq(applications.id, applicationId)),
    )
    .limit(1);

  return application ?? null;
}

/**
 * Creates one application per (user, job). The unique index is the source of
 * truth: a repeated call returns the existing row and never duplicates it.
 */
export async function createApplication(
  userId: string,
  jobId: string,
): Promise<Application> {
  const [inserted] = await db
    .insert(applications)
    .values({ userId, jobId })
    .onConflictDoNothing({ target: [applications.userId, applications.jobId] })
    .returning();

  if (inserted) {
    await recordAuditEvent({
      userId,
      action: "application.created",
      recordType: "application",
      recordId: inserted.id,
      metadata: { jobId },
    });

    return inserted;
  }

  const [application] = await db
    .select()
    .from(applications)
    .where(and(eq(applications.userId, userId), eq(applications.jobId, jobId)))
    .limit(1);

  if (!application) {
    throw new Error("Application could not be created.");
  }

  return application;
}

/** Update or clear the private notes on an application. */
export async function updateApplicationNotes(
  userId: string,
  applicationId: string,
  notes: string | null,
): Promise<Application | null> {
  const cleaned = notes?.trim() ? notes.trim() : null;

  const [updated] = await db
    .update(applications)
    .set({ notes: cleaned, updatedAt: new Date() })
    .where(
      and(eq(applications.userId, userId), eq(applications.id, applicationId)),
    )
    .returning();

  return updated ?? null;
}

export async function updateApplicationStatus(
  userId: string,
  applicationId: string,
  nextStatus: ApplicationStatus,
): Promise<Application | null> {
  const current = await getApplication(userId, applicationId);

  if (!current) return null;

  if (
    current.status !== nextStatus &&
    !allowedNextStatuses(current.status).includes(nextStatus)
  ) {
    throw new InvalidStatusTransitionError(current.status, nextStatus);
  }

  const [updated] = await db
    .update(applications)
    .set({
      status: nextStatus,
      updatedAt: new Date(),
      appliedAt:
        nextStatus === "applied" && !current.appliedAt
          ? new Date()
          : current.appliedAt,
    })
    .where(
      and(eq(applications.userId, userId), eq(applications.id, applicationId)),
    )
    .returning();

  return updated ?? null;
}
