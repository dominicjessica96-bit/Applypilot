import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { user } from "@/lib/db/schema";
import {
  listArtifacts,
  type ArtifactContent,
  type ArtifactRecord,
} from "@/lib/repositories/artifacts";
import { listApplications } from "@/lib/repositories/applications";
import { listAuditEvents } from "@/lib/repositories/audit";
import {
  getCareerProfile,
  getLatestSnapshot,
  listFacts,
} from "@/lib/repositories/career-profiles";
import { listCvFiles } from "@/lib/repositories/cv-files";
import { getSavedJobIds } from "@/lib/repositories/jobs";
import { getPreferences } from "@/lib/repositories/preferences";
import { getProfile } from "@/lib/repositories/profiles";

export const ACCOUNT_EXPORT_VERSION = 1;

export type AccountExport = {
  schemaVersion: number;
  exportedAt: string;
  account: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    createdAt: Date;
  };
  profile: Awaited<ReturnType<typeof getProfile>>;
  careerProfile: Awaited<ReturnType<typeof getCareerProfile>>;
  facts: Awaited<ReturnType<typeof listFacts>>;
  latestSnapshot: Awaited<ReturnType<typeof getLatestSnapshot>>;
  cvFiles: Array<{
    id: string;
    originalName: string | null;
    mime: string | null;
    sizeBytes: number | null;
    sha256: string | null;
    pageCount: number | null;
    parseStatus: string;
    createdAt: Date;
    deletedAt: Date | null;
  }>;
  preferences: Awaited<ReturnType<typeof getPreferences>>;
  applications: Array<{
    application: Awaited<ReturnType<typeof listApplications>>[number];
    artifacts: Array<
      Omit<ArtifactRecord, "content"> & { content: ArtifactContent }
    >;
  }>;
  savedJobIds: string[];
  auditEvents: Awaited<ReturnType<typeof listAuditEvents>>;
};

/**
 * Builds the machine-readable copy of everything tied to one account. Every
 * query is scoped by the session user id. Storage keys, password hashes, and
 * session tokens are deliberately excluded.
 */
export async function buildAccountExport(
  userId: string,
): Promise<AccountExport | null> {
  const [account] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (!account) return null;

  const [
    profile,
    careerProfile,
    facts,
    latestSnapshot,
    cvFiles,
    preferences,
    applications,
    savedJobIds,
    auditEvents,
  ] = await Promise.all([
    getProfile(userId),
    getCareerProfile(userId),
    listFacts(userId),
    getLatestSnapshot(userId),
    listCvFiles(userId, { includeDeleted: true }),
    getPreferences(userId),
    listApplications(userId),
    getSavedJobIds(userId),
    listAuditEvents(userId, 1000),
  ]);

  const applicationsWithArtifacts = await Promise.all(
    applications.map(async (application) => ({
      application,
      artifacts: await listArtifacts(application.id),
    })),
  );

  return {
    schemaVersion: ACCOUNT_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    account,
    profile,
    careerProfile,
    facts,
    latestSnapshot,
    cvFiles: cvFiles.map((file) => ({
      id: file.id,
      originalName: file.originalName,
      mime: file.mime,
      sizeBytes: file.sizeBytes,
      sha256: file.sha256,
      pageCount: file.pageCount,
      parseStatus: file.parseStatus,
      createdAt: file.createdAt,
      deletedAt: file.deletedAt,
    })),
    preferences,
    applications: applicationsWithArtifacts,
    savedJobIds: [...savedJobIds],
    auditEvents,
  };
}
