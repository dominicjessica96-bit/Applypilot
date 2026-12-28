import "server-only";

import { count, eq, gte, isNotNull, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  applicationArtifacts,
  applications,
  auditEvents,
  careerProfiles,
  cvFiles,
  jobs,
  matchAnalyses,
  profileFacts,
  profiles,
  user,
} from "@/lib/db/schema";

export type AdminMetrics = {
  generatedAt: string;
  users: {
    total: number;
    verified: number;
    deleted: number;
    newLast7Days: number;
  };
  career: {
    verifiedProfiles: number;
    facts: number;
    cvFiles: number;
  };
  jobs: {
    active: number;
    total: number;
    matchAnalyses: number;
  };
  applications: {
    total: number;
    byStatus: Record<string, number>;
    artifacts: number;
    blockedArtifacts: number;
    exports: number;
    dataExports: number;
  };
};

async function scalar(query: Promise<Array<{ value: number | string }>>) {
  const [row] = await query;
  return Number(row?.value ?? 0);
}

/**
 * Real, non-fabricated product metrics for the pilot. Reads only aggregate
 * counts — no emails, CV text, or per-user identifiers leave this module.
 */
export async function getAdminMetrics(): Promise<AdminMetrics> {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    verifiedUsers,
    deletedUsers,
    newUsers,
    verifiedProfiles,
    facts,
    cvFilesCount,
    activeJobs,
    totalJobs,
    matchCount,
    applicationCount,
    artifactCount,
    blockedArtifacts,
    exports,
    dataExports,
    statusRows,
  ] = await Promise.all([
    scalar(db.select({ value: count() }).from(user)),
    scalar(
      db
        .select({ value: count() })
        .from(user)
        .where(eq(user.emailVerified, true)),
    ),
    scalar(
      db
        .select({ value: count() })
        .from(profiles)
        .where(isNotNull(profiles.deletedAt)),
    ),
    scalar(
      db
        .select({ value: count() })
        .from(user)
        .where(gte(user.createdAt, sevenDaysAgo)),
    ),
    scalar(
      db
        .select({ value: count() })
        .from(careerProfiles)
        .where(eq(careerProfiles.status, "verified")),
    ),
    scalar(db.select({ value: count() }).from(profileFacts)),
    scalar(db.select({ value: count() }).from(cvFiles)),
    scalar(
      db.select({ value: count() }).from(jobs).where(eq(jobs.status, "active")),
    ),
    scalar(db.select({ value: count() }).from(jobs)),
    scalar(db.select({ value: count() }).from(matchAnalyses)),
    scalar(db.select({ value: count() }).from(applications)),
    scalar(db.select({ value: count() }).from(applicationArtifacts)),
    scalar(
      db
        .select({ value: count() })
        .from(applicationArtifacts)
        .where(
          sql`(${applicationArtifacts.groundingReport}->>'canExport') = 'false'`,
        ),
    ),
    scalar(
      db
        .select({ value: count() })
        .from(auditEvents)
        .where(eq(auditEvents.action, "artifact.exported")),
    ),
    scalar(
      db
        .select({ value: count() })
        .from(auditEvents)
        .where(eq(auditEvents.action, "account.data_exported")),
    ),
    db
      .select({ status: applications.status, value: count() })
      .from(applications)
      .groupBy(applications.status),
  ]);

  const byStatus: Record<string, number> = {};
  for (const row of statusRows) {
    byStatus[row.status] = Number(row.value);
  }

  return {
    generatedAt: new Date().toISOString(),
    users: {
      total: totalUsers,
      verified: verifiedUsers,
      deleted: deletedUsers,
      newLast7Days: newUsers,
    },
    career: {
      verifiedProfiles,
      facts,
      cvFiles: cvFilesCount,
    },
    jobs: {
      active: activeJobs,
      total: totalJobs,
      matchAnalyses: matchCount,
    },
    applications: {
      total: applicationCount,
      byStatus,
      artifacts: artifactCount,
      blockedArtifacts,
      exports,
      dataExports,
    },
  };
}
