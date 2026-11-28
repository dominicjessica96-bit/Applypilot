import { and, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  applications,
  type Application,
  type ApplicationStatus,
} from "@/lib/db/schema";

const allowedTransitions: Record<ApplicationStatus, ApplicationStatus[]> = {
  saved: ["preparing", "withdrawn"],
  preparing: ["saved", "ready", "withdrawn"],
  ready: ["preparing", "applied", "withdrawn"],
  applied: ["interview", "rejected", "withdrawn"],
  interview: ["offer", "rejected", "withdrawn"],
  offer: ["withdrawn"],
  rejected: [],
  withdrawn: [],
};

export class InvalidStatusTransitionError extends Error {
  constructor(from: ApplicationStatus, to: ApplicationStatus) {
    super(`An application cannot move from "${from}" to "${to}".`);
    this.name = "InvalidStatusTransitionError";
  }
}

export async function listApplications(userId: string): Promise<Application[]> {
  return db
    .select()
    .from(applications)
    .where(eq(applications.userId, userId))
    .orderBy(desc(applications.updatedAt));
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

export async function createApplication(
  userId: string,
  jobId: string,
): Promise<Application> {
  await db
    .insert(applications)
    .values({ userId, jobId })
    .onConflictDoNothing({ target: [applications.userId, applications.jobId] });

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

export async function updateApplicationStatus(
  userId: string,
  applicationId: string,
  nextStatus: ApplicationStatus,
): Promise<Application | null> {
  const current = await getApplication(userId, applicationId);

  if (!current) return null;

  if (
    current.status !== nextStatus &&
    !allowedTransitions[current.status].includes(nextStatus)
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
