import { beforeEach, describe, expect, it } from "vitest";

import type {
  CoverLetter,
  GroundingReport,
  TailoredResume,
} from "@/lib/generation/types";
import {
  deleteArtifacts,
  getArtifact,
  hasBlockingIssues,
  listArtifactHistory,
  listArtifacts,
  saveArtifact,
} from "@/lib/repositories/artifacts";
import { createApplication } from "@/lib/repositories/applications";
import { upsertPastedJob } from "@/lib/repositories/jobs";

import { createUser, setupTestDatabase } from "./helpers/db";

const USER_ID = "user-a";

/* ==========================================================================
   Fixtures
   ========================================================================== */

const CLEAN_REPORT: GroundingReport = {
  issues: [],
  canExport: true,
  blockingCount: 0,
  advisoryCount: 0,
};

const BLOCKED_REPORT: GroundingReport = {
  issues: [
    {
      claimIndex: 0,
      severity: "blocking",
      code: "entity-mismatch",
      message: '"Google" does not appear in the cited evidence.',
      claimText: "Software Engineer at Google",
      evidenceFactIds: ["fact-1"],
    },
  ],
  canExport: false,
  blockingCount: 1,
  advisoryCount: 0,
};

const RESUME: TailoredResume = {
  headline: {
    text: "Software Engineer at Acme Corp",
    evidenceFactIds: ["fact-1"],
  },
  sections: [],
  skills: [],
};

const LETTER: CoverLetter = {
  greeting: "Dear Hiring Manager,",
  paragraphs: [
    { text: "I led a team at Acme Corp.", evidenceFactIds: ["fact-1"] },
  ],
  closing: "Sincerely,",
};

async function makeApplication(): Promise<string> {
  const { id: jobId } = await upsertPastedJob(USER_ID, {
    title: "Frontend Engineer",
    company: "Acme",
    location: "Remote",
    sourceUrl: "https://example.test/jobs/pasted-1",
    workMode: "remote",
    descriptionText: "TypeScript React role for the product team.",
  });
  const application = await createApplication(USER_ID, jobId);
  return application.id;
}

beforeEach(async () => {
  await setupTestDatabase();
  await createUser(USER_ID);
});

/* ==========================================================================
   Save + read
   ========================================================================== */

describe("artifact repository", () => {
  it("saves and reads back an artifact", async () => {
    const applicationId = await makeApplication();

    const saved = await saveArtifact(
      applicationId,
      "cv",
      "json",
      RESUME,
      CLEAN_REPORT,
    );

    expect(saved.revision).toBe(1);

    const fetched = await getArtifact(applicationId, "cv");
    expect(fetched?.id).toBe(saved.id);
    expect(fetched?.content).toEqual(RESUME);
    expect(fetched?.groundingReport.canExport).toBe(true);
  });

  it("returns null when no artifact exists", async () => {
    const applicationId = await makeApplication();
    expect(await getArtifact(applicationId, "cv")).toBeNull();
  });

  it("only returns artifacts of the requested kind", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);
    await saveArtifact(
      applicationId,
      "cover_letter",
      "json",
      LETTER,
      CLEAN_REPORT,
    );

    const cv = await getArtifact(applicationId, "cv");
    expect(cv?.kind).toBe("cv");

    const letter = await getArtifact(applicationId, "cover_letter");
    expect(letter?.kind).toBe("cover_letter");
  });
});

/* ==========================================================================
   Revision history
   ========================================================================== */

describe("revision history", () => {
  it("increments the revision on every save", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);
    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);
    const third = await saveArtifact(
      applicationId,
      "cv",
      "json",
      RESUME,
      CLEAN_REPORT,
    );

    expect(third.revision).toBe(3);
  });

  it("preserves previous revisions as history", async () => {
    const applicationId = await makeApplication();

    const v1Content: TailoredResume = {
      ...RESUME,
      headline: { text: "First version", evidenceFactIds: ["fact-1"] },
    };
    const v2Content: TailoredResume = {
      ...RESUME,
      headline: { text: "Second version", evidenceFactIds: ["fact-1"] },
    };

    await saveArtifact(applicationId, "cv", "json", v1Content, CLEAN_REPORT);
    await saveArtifact(applicationId, "cv", "json", v2Content, CLEAN_REPORT);

    const history = await listArtifactHistory(applicationId, "cv");

    expect(history).toHaveLength(2);
    expect(history[0].revision).toBe(2); // newest first
    expect(history[0].content).toEqual(v2Content);
    expect(history[1].revision).toBe(1);
    expect(history[1].content).toEqual(v1Content);
  });

  it("getArtifact always returns the newest revision", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);
    const edited: TailoredResume = {
      ...RESUME,
      headline: { text: "Edited headline", evidenceFactIds: ["fact-1"] },
    };
    await saveArtifact(applicationId, "cv", "json", edited, CLEAN_REPORT);

    const latest = await getArtifact(applicationId, "cv");
    expect(latest?.revision).toBe(2);
    expect(latest?.content).toEqual(edited);
  });

  it("lists all artifacts for an application", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);
    await saveArtifact(
      applicationId,
      "cover_letter",
      "json",
      LETTER,
      CLEAN_REPORT,
    );

    const all = await listArtifacts(applicationId);
    expect(all).toHaveLength(2);
  });

  it("deletes every artifact for an application", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);
    await saveArtifact(
      applicationId,
      "cover_letter",
      "json",
      LETTER,
      CLEAN_REPORT,
    );

    await deleteArtifacts(applicationId);

    expect(await listArtifacts(applicationId)).toHaveLength(0);
  });
});

/* ==========================================================================
   Export gate
   ========================================================================== */

describe("hasBlockingIssues (export gate)", () => {
  it("is false when no artifacts exist", async () => {
    const applicationId = await makeApplication();
    expect(await hasBlockingIssues(applicationId)).toBe(false);
  });

  it("is false when the latest revisions are clean", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);

    expect(await hasBlockingIssues(applicationId)).toBe(false);
  });

  it("is true when the latest revision has blocking issues", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, BLOCKED_REPORT);

    expect(await hasBlockingIssues(applicationId)).toBe(true);
  });

  it("an old blocked revision does not block after a clean fix", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, BLOCKED_REPORT);
    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);

    // Only the latest revision counts.
    expect(await hasBlockingIssues(applicationId)).toBe(false);
  });

  it("checks every kind, not just the resume", async () => {
    const applicationId = await makeApplication();

    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);
    await saveArtifact(
      applicationId,
      "cover_letter",
      "json",
      LETTER,
      BLOCKED_REPORT,
    );

    expect(await hasBlockingIssues(applicationId)).toBe(true);
  });
});
