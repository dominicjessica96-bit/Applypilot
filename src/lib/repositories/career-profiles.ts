import { and, asc, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  careerProfiles,
  profileFacts,
  profileSnapshots,
  type CareerProfile,
  type ProfileFact,
  type ProfileSnapshot,
} from "@/lib/db/schema";
import type { DraftFact, FactKind } from "@/lib/cv/types";

export class EmptyProfileError extends Error {
  constructor() {
    super("Add at least one fact before verifying your profile.");
    this.name = "EmptyProfileError";
  }
}

export type FactInput = {
  kind: FactKind;
  title: string;
  organization?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  isCurrent?: boolean;
  location?: string | null;
  description?: string | null;
  bullets?: string[];
  skills?: string[];
  sourceQuote?: string | null;
  sourcePage?: number | null;
  confidence?: number | null;
};

export async function ensureCareerProfile(
  userId: string,
): Promise<CareerProfile> {
  await db
    .insert(careerProfiles)
    .values({ userId })
    .onConflictDoNothing({ target: careerProfiles.userId });

  const profile = await getCareerProfile(userId);

  if (!profile) {
    throw new Error("Career profile could not be created for this account.");
  }

  return profile;
}

export async function getCareerProfile(
  userId: string,
): Promise<CareerProfile | null> {
  const [profile] = await db
    .select()
    .from(careerProfiles)
    .where(eq(careerProfiles.userId, userId))
    .limit(1);

  return profile ?? null;
}

/**
 * Every fact query is scoped through the owner's career profile. A fact id from
 * another account matches nothing, so it can never be read, changed, or deleted.
 */
export async function listFacts(userId: string): Promise<ProfileFact[]> {
  const profile = await getCareerProfile(userId);

  if (!profile) return [];

  return db
    .select()
    .from(profileFacts)
    .where(eq(profileFacts.careerProfileId, profile.id))
    .orderBy(
      asc(profileFacts.position),
      asc(profileFacts.createdAt),
      asc(profileFacts.title),
    );
}

function toRow(fact: {
  kind: FactKind;
  title: string;
  organization?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  isCurrent?: boolean;
  location?: string | null;
  description?: string | null;
  bullets?: string[];
  skills?: string[];
  sourceQuote?: string | null;
  sourcePage?: number | null;
  confidence?: number | null;
}) {
  return {
    kind: fact.kind,
    title: fact.title,
    organization: fact.organization ?? null,
    startDate: fact.startDate ?? null,
    endDate: fact.endDate ?? null,
    isCurrent: fact.isCurrent ?? false,
    location: fact.location ?? null,
    description: fact.description ?? null,
    bullets: fact.bullets ?? [],
    skills: fact.skills ?? [],
    sourceQuote: fact.sourceQuote ?? null,
    sourcePage: fact.sourcePage ?? null,
    confidence: fact.confidence ?? null,
  };
}

/** Replaces the whole draft with a freshly extracted set of facts. */
export async function replaceFacts(
  userId: string,
  facts: Array<DraftFact | FactInput>,
): Promise<ProfileFact[]> {
  const profile = await ensureCareerProfile(userId);

  return db.transaction(async (tx) => {
    await tx
      .delete(profileFacts)
      .where(eq(profileFacts.careerProfileId, profile.id));

    if (facts.length === 0) {
      await tx
        .update(careerProfiles)
        .set({ status: "draft", verifiedAt: null, updatedAt: new Date() })
        .where(eq(careerProfiles.id, profile.id));

      return [];
    }

    const rows = await tx
      .insert(profileFacts)
      .values(
        facts.map((fact, index) => ({
          careerProfileId: profile.id,
          position: index,
          ...toRow(fact),
        })),
      )
      .returning();

    await tx
      .update(careerProfiles)
      .set({ status: "draft", verifiedAt: null, updatedAt: new Date() })
      .where(eq(careerProfiles.id, profile.id));

    return rows;
  });
}

export async function addFact(
  userId: string,
  input: FactInput,
): Promise<ProfileFact> {
  const profile = await ensureCareerProfile(userId);

  return db.transaction(async (tx) => {
    const [last] = await tx
      .select({ position: profileFacts.position })
      .from(profileFacts)
      .where(eq(profileFacts.careerProfileId, profile.id))
      .orderBy(desc(profileFacts.position))
      .limit(1);

    const [fact] = await tx
      .insert(profileFacts)
      .values({
        careerProfileId: profile.id,
        position: (last?.position ?? -1) + 1,
        ...toRow(input),
      })
      .returning();

    await tx
      .update(careerProfiles)
      .set({ status: "draft", verifiedAt: null, updatedAt: new Date() })
      .where(eq(careerProfiles.id, profile.id));

    return fact;
  });
}

export async function updateFact(
  userId: string,
  factId: string,
  values: Partial<FactInput>,
): Promise<ProfileFact | null> {
  const profile = await getCareerProfile(userId);

  if (!profile) return null;

  const [fact] = await db
    .update(profileFacts)
    .set({
      ...(values.kind ? { kind: values.kind } : {}),
      ...(values.title !== undefined ? { title: values.title } : {}),
      ...(values.organization !== undefined
        ? { organization: values.organization }
        : {}),
      ...(values.startDate !== undefined
        ? { startDate: values.startDate }
        : {}),
      ...(values.endDate !== undefined ? { endDate: values.endDate } : {}),
      ...(values.isCurrent !== undefined
        ? { isCurrent: values.isCurrent }
        : {}),
      ...(values.location !== undefined ? { location: values.location } : {}),
      ...(values.description !== undefined
        ? { description: values.description }
        : {}),
      ...(values.bullets !== undefined ? { bullets: values.bullets } : {}),
      ...(values.skills !== undefined ? { skills: values.skills } : {}),
      ...(values.confidence !== undefined
        ? { confidence: values.confidence }
        : {}),
      verified: false,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(profileFacts.id, factId),
        eq(profileFacts.careerProfileId, profile.id),
      ),
    )
    .returning();

  if (!fact) return null;

  await db
    .update(careerProfiles)
    .set({ status: "draft", verifiedAt: null, updatedAt: new Date() })
    .where(eq(careerProfiles.id, profile.id));

  return fact;
}

export async function deleteFact(
  userId: string,
  factId: string,
): Promise<boolean> {
  const profile = await getCareerProfile(userId);

  if (!profile) return false;

  const deleted = await db
    .delete(profileFacts)
    .where(
      and(
        eq(profileFacts.id, factId),
        eq(profileFacts.careerProfileId, profile.id),
      ),
    )
    .returning({ id: profileFacts.id });

  if (deleted.length === 0) return false;

  await db
    .update(careerProfiles)
    .set({ status: "draft", verifiedAt: null, updatedAt: new Date() })
    .where(eq(careerProfiles.id, profile.id));

  return true;
}

/**
 * Marks every fact verified and freezes an immutable snapshot at the next
 * revision. The snapshot is what application drafts will be grounded in.
 */
export async function verifyCareerProfile(userId: string): Promise<{
  profile: CareerProfile;
  snapshot: ProfileSnapshot;
}> {
  const existing = await getCareerProfile(userId);

  if (!existing) throw new EmptyProfileError();

  return db.transaction(async (tx) => {
    const facts = await tx
      .select()
      .from(profileFacts)
      .where(eq(profileFacts.careerProfileId, existing.id))
      .orderBy(asc(profileFacts.position), asc(profileFacts.createdAt));

    if (facts.length === 0) throw new EmptyProfileError();

    const revision = existing.currentRevision + 1;

    await tx
      .update(profileFacts)
      .set({ verified: true, updatedAt: new Date() })
      .where(eq(profileFacts.careerProfileId, existing.id));

    const [snapshot] = await tx
      .insert(profileSnapshots)
      .values({
        careerProfileId: existing.id,
        revision,
        createdBy: userId,
        snapshot: {
          revision,
          facts: facts.map((fact) => ({
            position: fact.position,
            kind: fact.kind,
            title: fact.title,
            organization: fact.organization,
            startDate: fact.startDate,
            endDate: fact.endDate,
            isCurrent: fact.isCurrent,
            location: fact.location,
            description: fact.description,
            bullets: fact.bullets,
            skills: fact.skills,
            sourceQuote: fact.sourceQuote,
          })),
        },
      })
      .returning();

    const [profile] = await tx
      .update(careerProfiles)
      .set({
        status: "verified",
        verifiedAt: new Date(),
        currentRevision: revision,
        updatedAt: new Date(),
      })
      .where(eq(careerProfiles.id, existing.id))
      .returning();

    return { profile, snapshot };
  });
}

export async function getLatestSnapshot(
  userId: string,
): Promise<ProfileSnapshot | null> {
  const profile = await getCareerProfile(userId);

  if (!profile) return null;

  const [snapshot] = await db
    .select()
    .from(profileSnapshots)
    .where(eq(profileSnapshots.careerProfileId, profile.id))
    .orderBy(desc(profileSnapshots.revision))
    .limit(1);

  return snapshot ?? null;
}
