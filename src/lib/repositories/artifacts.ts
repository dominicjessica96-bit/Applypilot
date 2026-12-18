import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { applicationArtifacts } from "@/lib/db/schema";
import type {
  ArtifactKind,
  ArtifactFormat,
  TailoredResume,
  CoverLetter,
  AnswerDraft,
  GroundingReport,
} from "@/lib/generation/types";

/* ==========================================================================
   Types
   ========================================================================== */

export type ArtifactContent = TailoredResume | CoverLetter | AnswerDraft;

export type ArtifactRecord = {
  id: string;
  applicationId: string;
  kind: ArtifactKind;
  format: ArtifactFormat;
  content: ArtifactContent;
  groundingReport: GroundingReport;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
};

/* ==========================================================================
   Repository functions
   ========================================================================== */

/**
 * Get the latest revision of a given kind for an application.
 */
export async function getArtifact(
  applicationId: string,
  kind: ArtifactKind,
): Promise<ArtifactRecord | null> {
  const [artifact] = await db
    .select()
    .from(applicationArtifacts)
    .where(
      and(
        eq(applicationArtifacts.applicationId, applicationId),
        eq(applicationArtifacts.kind, kind),
      ),
    )
    .orderBy(desc(applicationArtifacts.revision))
    .limit(1);

  return artifact ?? null;
}

/**
 * List all artifacts for an application, newest revision first.
 */
export async function listArtifacts(
  applicationId: string,
): Promise<ArtifactRecord[]> {
  return db
    .select()
    .from(applicationArtifacts)
    .where(eq(applicationArtifacts.applicationId, applicationId))
    .orderBy(desc(applicationArtifacts.revision));
}

/**
 * List the revision history of one artifact kind, newest first. Older
 * revisions are preserved so the workspace can show version history.
 */
export async function listArtifactHistory(
  applicationId: string,
  kind: ArtifactKind,
): Promise<ArtifactRecord[]> {
  return db
    .select()
    .from(applicationArtifacts)
    .where(
      and(
        eq(applicationArtifacts.applicationId, applicationId),
        eq(applicationArtifacts.kind, kind),
      ),
    )
    .orderBy(desc(applicationArtifacts.revision));
}

async function nextRevision(
  applicationId: string,
  kind: ArtifactKind,
): Promise<number> {
  const latest = await getArtifact(applicationId, kind);
  return latest ? latest.revision + 1 : 1;
}

/**
 * Save a new revision of an artifact (generation or regeneration). Previous
 * revisions are kept as history.
 */
export async function saveArtifact(
  applicationId: string,
  kind: ArtifactKind,
  format: ArtifactFormat,
  content: ArtifactContent,
  groundingReport: GroundingReport,
): Promise<ArtifactRecord> {
  const revision = await nextRevision(applicationId, kind);

  const [artifact] = await db
    .insert(applicationArtifacts)
    .values({
      applicationId,
      kind,
      format,
      content,
      groundingReport,
      revision,
    })
    .returning();

  if (!artifact) {
    throw new Error("Failed to save artifact.");
  }

  return artifact;
}

/**
 * Persist an edit as a new revision, preserving the previous content for
 * version history.
 */
export async function updateArtifact(
  applicationId: string,
  kind: ArtifactKind,
  format: ArtifactFormat,
  content: ArtifactContent,
  groundingReport: GroundingReport,
): Promise<ArtifactRecord | null> {
  try {
    return await saveArtifact(
      applicationId,
      kind,
      format,
      content,
      groundingReport,
    );
  } catch {
    return null;
  }
}

/**
 * Delete all artifacts for an application.
 */
export async function deleteArtifacts(applicationId: string): Promise<void> {
  await db
    .delete(applicationArtifacts)
    .where(eq(applicationArtifacts.applicationId, applicationId));
}

/**
 * Check whether the LATEST revision of any artifact kind has blocking
 * grounding issues. Used for export gating — older revisions do not block.
 */
export async function hasBlockingIssues(
  applicationId: string,
): Promise<boolean> {
  const kinds: ArtifactKind[] = ["cv", "cover_letter", "answer"];

  for (const kind of kinds) {
    const latest = await getArtifact(applicationId, kind);
    if (latest && !latest.groundingReport.canExport) {
      return true;
    }
  }

  return false;
}
