import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { matchAnalyses } from "@/lib/db/schema";
import {
  addFact,
  listFacts,
  updateFact,
  verifyCareerProfile,
} from "@/lib/repositories/career-profiles";
import {
  getFitAnalysisForJob,
  type FitAnalysisReady,
} from "@/lib/repositories/fit";
import { upsertImportedJob, upsertPastedJob } from "@/lib/repositories/jobs";
import { upsertPreferences } from "@/lib/repositories/preferences";
import { ensureProfile } from "@/lib/repositories/profiles";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const NOW = new Date("2026-12-15T12:00:00.000Z");

const IMPORTED = {
  title: "Frontend Engineer",
  company: "Acme",
  sourceUrl: "https://example.test/jobs/1",
  location: "Remote",
  workMode: "remote" as const,
  employmentType: "Full-time",
  seniority: "Senior",
  descriptionText: "Proficient in React and SQL.",
  sourceName: "Remotive",
  sourceTermsUrl: "https://remotive.com/terms",
  postedAt: NOW,
  expiresAt: new Date("2027-01-15T00:00:00.000Z"),
};

function ready(
  view: Awaited<ReturnType<typeof getFitAnalysisForJob>>,
): FitAnalysisReady {
  if (view.state !== "ready") {
    throw new Error(`Expected a ready fit analysis, got ${view.state}`);
  }

  return view;
}

async function verifySkills(userId: string, skills: string[]) {
  const fact = await addFact(userId, {
    kind: "skill",
    title: "Skills",
    skills,
  });

  return { fact, verified: await verifyCareerProfile(userId) };
}

beforeEach(async () => {
  await setupTestDatabase();
  await createUser("user-a");
  await createUser("user-b");
});

describe("fit analysis repository", () => {
  it("waits for a verified profile and explains why", async () => {
    const job = await upsertImportedJob(IMPORTED);

    const empty = await getFitAnalysisForJob("user-a", job.id, { now: NOW });
    expect(empty.state).toBe("profile-not-ready");
    if (empty.state === "profile-not-ready") {
      expect(empty.reason).toBe("empty");
      expect(empty.job.id).toBe(job.id);
    }

    await addFact("user-a", {
      kind: "skill",
      title: "React",
      skills: ["React"],
    });

    const draft = await getFitAnalysisForJob("user-a", job.id, { now: NOW });
    expect(draft.state).toBe("profile-not-ready");
    if (draft.state === "profile-not-ready") {
      expect(draft.reason).toBe("draft");
    }

    await verifyCareerProfile("user-a");
    const verified = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );

    expect(verified.profileRevision).toBe(1);
    expect(verified.cached).toBe(false);
    expect(verified.analysis.criteria[0].status).toBe("partial");
  });

  it("caches a result until the profile changes or a refresh is forced", async () => {
    const job = await upsertImportedJob(IMPORTED);
    const { fact, verified } = await verifySkills("user-a", ["React", "SQL"]);

    const first = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(first.cached).toBe(false);
    expect(first.profileRevision).toBe(verified.profile.currentRevision);
    expect(first.analysis.criteria[0]).toMatchObject({
      status: "supported",
      evidenceFactIds: [fact.id],
    });

    const second = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(second.cached).toBe(true);
    expect(second.computedAt.getTime()).toBe(first.computedAt.getTime());

    await updateFact("user-a", fact.id, {
      skills: ["React"],
      sourceQuote: null,
    });

    const edited = await getFitAnalysisForJob("user-a", job.id, { now: NOW });
    expect(edited.state).toBe("profile-not-ready");
    if (edited.state === "profile-not-ready") {
      expect(edited.reason).toBe("draft");
    }

    const reverified = await verifyCareerProfile("user-a");
    expect(reverified.profile.currentRevision).toBe(2);

    const afterReverify = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(afterReverify.cached).toBe(false);
    expect(afterReverify.profileRevision).toBe(2);
    expect(afterReverify.analysis.criteria[0].status).toBe("partial");

    const later = new Date("2026-12-20T08:00:00.000Z");
    const forced = ready(
      await getFitAnalysisForJob("user-a", job.id, {
        now: later,
        force: true,
      }),
    );
    expect(forced.cached).toBe(false);
    expect(forced.computedAt.getTime()).toBe(later.getTime());
  });

  it("recomputes when gate preferences, profile location, or job text change", async () => {
    const job = await upsertImportedJob({
      ...IMPORTED,
      descriptionText: [
        "Must be based in the United States.",
        "Must be authorized to work in the United States without sponsorship.",
        "Proficient in React.",
      ].join("\n"),
    });
    await verifySkills("user-a", ["React"]);

    const initial = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(initial.cached).toBe(false);
    expect(
      initial.analysis.criteria.map((item) => [item.kind, item.status]),
    ).toEqual([
      ["location", "not-evidenced"],
      ["authorization", "not-evidenced"],
      ["skill", "supported"],
    ]);

    const cached = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(cached.cached).toBe(true);

    await upsertPreferences("user-a", {
      locations: ["Lagos, Nigeria"],
      authorization: "needs_sponsorship",
    });

    const gated = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(gated.cached).toBe(false);
    expect(
      gated.analysis.criteria.map((item) => [item.kind, item.status]),
    ).toEqual([
      ["location", "not-eligible"],
      ["authorization", "not-eligible"],
      ["skill", "supported"],
    ]);
    expect(gated.analysis.summary.notEligible).toBe(2);

    const gatedAgain = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(gatedAgain.cached).toBe(true);

    await ensureProfile("user-a", {
      location: "Austin, Texas, United States",
    });
    await upsertPreferences("user-a", { locations: [], authorization: null });

    const movedProfile = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(movedProfile.cached).toBe(false);
    expect(
      movedProfile.analysis.criteria.map((item) => [item.kind, item.status]),
    ).toEqual([
      ["location", "not-evidenced"],
      ["authorization", "not-evidenced"],
      ["skill", "supported"],
    ]);

    const updatedJob = await upsertImportedJob({
      ...IMPORTED,
      descriptionText: "Proficient in React.",
    });
    expect(updatedJob.id).toBe(job.id);

    const newText = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(newText.cached).toBe(false);
    expect(newText.analysis.criteria).toHaveLength(1);
    expect(newText.analysis.criteria[0].kind).toBe("skill");
  });

  it("isolates analyses per user and hides private pasted jobs", async () => {
    const job = await upsertImportedJob(IMPORTED);
    const { fact: factA } = await verifySkills("user-a", ["React", "SQL"]);
    const { fact: factB } = await verifySkills("user-b", ["Python"]);

    const forA = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    const forB = ready(
      await getFitAnalysisForJob("user-b", job.id, { now: NOW }),
    );

    expect(forA.analysis.criteria[0]).toMatchObject({
      status: "supported",
      evidenceFactIds: [factA.id],
    });
    expect(forB.analysis.criteria[0]).toMatchObject({
      status: "not-evidenced",
      evidenceFactIds: [],
    });
    const factsA = await listFacts("user-a");
    const factsB = await listFacts("user-b");
    expect(factsA.some((fact) => fact.id === factB.id)).toBe(false);
    expect(factsB.some((fact) => fact.id === factA.id)).toBe(false);

    const pasted = await upsertPastedJob("user-a", {
      title: "Backend Engineer",
      company: "Private Co",
      location: "Lagos, Nigeria",
      sourceUrl: "https://example.test/private/1",
      workMode: "onsite",
      descriptionText: "Proficient in Python.",
    });

    const hidden = await getFitAnalysisForJob("user-b", pasted.id, {
      now: NOW,
    });
    expect(hidden).toEqual({ state: "not-found" });

    const own = ready(
      await getFitAnalysisForJob("user-a", pasted.id, { now: NOW }),
    );
    expect(own.job.id).toBe(pasted.id);
    expect(own.analysis.criteria[0].status).toBe("not-evidenced");

    const rows = await db.select().from(matchAnalyses);
    expect(rows).toHaveLength(3);
    expect(
      rows.filter((row) => row.userId === "user-b" && row.jobId === pasted.id),
    ).toHaveLength(0);
    expect(
      rows.some(
        (row) =>
          row.userId === "user-a" &&
          row.jobId === job.id &&
          row.criteria[0]?.evidenceFactIds.includes(factA.id) === true,
      ),
    ).toBe(true);

    const missing = await getFitAnalysisForJob(
      "user-a",
      "00000000-0000-4000-8000-000000000999",
      { now: NOW },
    );
    expect(missing).toEqual({ state: "not-found" });
  });

  it("recomputes and repairs a cached entry that fails validation", async () => {
    const job = await upsertImportedJob(IMPORTED);
    await verifySkills("user-a", ["React", "SQL"]);

    const first = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(first.cached).toBe(false);

    await db
      .update(matchAnalyses)
      .set({
        criteria: [
          {
            id: "req-1",
            requirement: "Proficient in React and SQL.",
            kind: "skill",
            status: "supported",
            evidenceFactIds: [],
            note: null,
          },
        ],
        summary: {
          total: 1,
          supported: 1,
          partial: 0,
          notEvidenced: 0,
          notEligible: 0,
        },
      })
      .where(
        and(
          eq(matchAnalyses.userId, "user-a"),
          eq(matchAnalyses.jobId, job.id),
        ),
      );

    const repaired = ready(
      await getFitAnalysisForJob("user-a", job.id, { now: NOW }),
    );
    expect(repaired.cached).toBe(false);
    expect(repaired.analysis.criteria[0].status).toBe("supported");
    expect(repaired.analysis.criteria[0].evidenceFactIds).toHaveLength(1);

    const [row] = await db
      .select()
      .from(matchAnalyses)
      .where(
        and(
          eq(matchAnalyses.userId, "user-a"),
          eq(matchAnalyses.jobId, job.id),
        ),
      );

    expect(row.criteria[0]?.evidenceFactIds).toHaveLength(1);
  });
});
