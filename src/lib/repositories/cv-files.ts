import { and, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { cvFiles, type CvFile } from "@/lib/db/schema";

export type NewCvFile = {
  storagePath: string;
  originalName?: string;
  mime?: string;
  sizeBytes?: number;
  sha256?: string;
  pageCount?: number;
  parseStatus?: "pending" | "processing" | "parsed" | "failed";
  parseError?: string | null;
};

export async function listCvFiles(
  userId: string,
  options: { includeDeleted?: boolean } = {},
): Promise<CvFile[]> {
  return db
    .select()
    .from(cvFiles)
    .where(
      options.includeDeleted
        ? eq(cvFiles.userId, userId)
        : and(eq(cvFiles.userId, userId), isNull(cvFiles.deletedAt)),
    )
    .orderBy(desc(cvFiles.createdAt));
}

export async function getCvFile(
  userId: string,
  cvFileId: string,
): Promise<CvFile | null> {
  const [file] = await db
    .select()
    .from(cvFiles)
    .where(
      and(
        eq(cvFiles.userId, userId),
        eq(cvFiles.id, cvFileId),
        isNull(cvFiles.deletedAt),
      ),
    )
    .limit(1);

  return file ?? null;
}

export async function createCvFile(
  userId: string,
  values: NewCvFile,
): Promise<CvFile> {
  const [file] = await db
    .insert(cvFiles)
    .values({ userId, ...values })
    .returning();

  return file;
}

export async function softDeleteCvFile(
  userId: string,
  cvFileId: string,
): Promise<CvFile | null> {
  const [file] = await db
    .update(cvFiles)
    .set({ deletedAt: new Date() })
    .where(and(eq(cvFiles.userId, userId), eq(cvFiles.id, cvFileId)))
    .returning();

  return file ?? null;
}
