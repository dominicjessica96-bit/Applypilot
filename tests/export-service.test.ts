import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { auditEvents } from "@/lib/db/schema";
import { extractDocxText, extractPdfText } from "@/lib/documents/ats";
import {
  EXPORT_RATE_LIMIT,
  EXPORT_URL_TTL_SECONDS,
  ExportError,
  exportApplicationArtifact,
} from "@/lib/exports/service";
import type {
  CoverLetter,
  GroundingReport,
  TailoredResume,
} from "@/lib/generation/types";
import { saveArtifact } from "@/lib/repositories/artifacts";
import { createApplication } from "@/lib/repositories/applications";
import { upsertPastedJob } from "@/lib/repositories/jobs";
import { ensureProfile } from "@/lib/repositories/profiles";
import { resetRateLimits } from "@/lib/security/rate-limit";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const USER_ID = "user-a";
const OTHER_USER = "user-b";
const EMAIL = "ada@example.test";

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
  headline: { text: "Product Engineer", evidenceFactIds: ["f1"] },
  summary: {
    text: "Engineer who ships accessible web applications.",
    evidenceFactIds: ["f1"],
  },
  sections: [
    {
      heading: "Experience",
      items: [
        {
          text: "Built the onboarding flow at Acme Corp.",
          evidenceFactIds: ["f1"],
        },
      ],
    },
  ],
  skills: [{ text: "TypeScript", evidenceFactIds: ["f2"] }],
};

const LETTER: CoverLetter = {
  greeting: "Dear Hiring Manager,",
  paragraphs: [
    {
      text: "I am applying for the Frontend Engineer role at Acme Corp.",
      evidenceFactIds: ["f1"],
    },
  ],
  closing: "Sincerely,",
};

async function seed(input?: {
  withArtifact?: "cv" | "cover_letter" | "both" | "none";
  report?: GroundingReport;
}): Promise<{ applicationId: string; artifactId: string | null }> {
  await ensureProfile(USER_ID, {
    fullName: "Ada Lovelace",
    phone: "+234 800 000 0000",
    location: "Lagos, Nigeria",
    links: { github: "https://github.com/ada" },
  });

  const { id: jobId } = await upsertPastedJob(USER_ID, {
    title: "Frontend Engineer",
    company: "Acme Corp",
    location: "Remote",
    sourceUrl: "https://example.test/jobs/frontend",
    workMode: "remote",
    descriptionText: "Build accessible interfaces with React and TypeScript.",
  });

  const application = await createApplication(USER_ID, jobId);
  const withArtifact = input?.withArtifact ?? "both";
  const report = input?.report ?? CLEAN_REPORT;
  let artifactId: string | null = null;

  if (withArtifact === "cv" || withArtifact === "both") {
    const artifact = await saveArtifact(
      application.id,
      "cv",
      "json",
      RESUME,
      report,
    );
    artifactId = artifact.id;
  }

  if (withArtifact === "cover_letter" || withArtifact === "both") {
    const artifact = await saveArtifact(
      application.id,
      "cover_letter",
      "json",
      LETTER,
      report,
    );
    artifactId ??= artifact.id;
  }

  return { applicationId: application.id, artifactId };
}

async function exportEvents() {
  return db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "artifact.exported"));
}

beforeEach(async () => {
  await setupTestDatabase();
  await createUser(USER_ID, EMAIL);
  await createUser(OTHER_USER, "other@example.test");
  resetRateLimits();
});

describe("export service — grounding gate", () => {
  it("blocks export with unresolved blocking claims and writes no audit event", async () => {
    const { applicationId } = await seed({
      withArtifact: "cv",
      report: BLOCKED_REPORT,
    });

    await expect(
      exportApplicationArtifact({
        userId: USER_ID,
        userEmail: EMAIL,
        applicationId,
        kind: "cv",
        format: "docx",
      }),
    ).rejects.toMatchObject({
      code: "export_blocked",
      blockingCount: 1,
    });

    expect(await exportEvents()).toHaveLength(0);
  });

  it("allows export once a newer clean revision replaces a blocked one", async () => {
    const { applicationId } = await seed({ withArtifact: "none" });

    await saveArtifact(applicationId, "cv", "json", RESUME, BLOCKED_REPORT);
    await saveArtifact(applicationId, "cv", "json", RESUME, CLEAN_REPORT);

    const result = await exportApplicationArtifact({
      userId: USER_ID,
      userEmail: EMAIL,
      applicationId,
      kind: "cv",
      format: "text",
    });

    expect(result.mode).toBe("text");
  });

  it("rejects an export when the requested artifact does not exist", async () => {
    const { applicationId } = await seed({ withArtifact: "cv" });

    await expect(
      exportApplicationArtifact({
        userId: USER_ID,
        userEmail: EMAIL,
        applicationId,
        kind: "cover_letter",
        format: "pdf",
      }),
    ).rejects.toMatchObject({ code: "artifact_missing" });
  });
});

describe("export service — formats and fallback", () => {
  it("returns inline DOCX bytes when storage is not configured", async () => {
    const { applicationId, artifactId } = await seed();
    const result = await exportApplicationArtifact({
      userId: USER_ID,
      userEmail: EMAIL,
      userName: "Ada",
      applicationId,
      kind: "cv",
      format: "docx",
    });

    expect(result.mode).toBe("inline");
    if (result.mode !== "inline") throw new Error("expected inline mode");

    expect(result.fileName).toBe("Ada-Lovelace-CV-Acme-Corp.docx");
    expect(result.contentType).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(result.artifactId).toBe(artifactId);
    expect(result.revision).toBe(1);
    expect(result.ats.ok).toBe(true);
    expect(Buffer.from(result.bytes).subarray(0, 2).toString("latin1")).toBe(
      "PK",
    );

    const text = await extractDocxText(result.bytes);
    expect(text).toContain("Ada Lovelace");
    expect(text).toContain(EMAIL);
    expect(text).toContain("+234 800 000 0000");
    expect(text).toContain("Lagos, Nigeria");
    expect(text).toContain("https://github.com/ada");
    expect(text).toContain("Built the onboarding flow at Acme Corp.");

    const events = await exportEvents();
    expect(events).toHaveLength(1);
    expect(events[0].userId).toBe(USER_ID);
    expect(events[0].recordType).toBe("application_artifact");
    expect(events[0].recordId).toBe(artifactId);
    expect(events[0].metadata).toMatchObject({
      applicationId,
      kind: "cv",
      format: "docx",
      revision: 1,
      mode: "inline",
    });

    // Audit metadata must never leak document text or the email address.
    const serialised = JSON.stringify(events[0].metadata);
    expect(serialised).not.toContain(EMAIL);
    expect(serialised).not.toContain("Built the onboarding flow");
  });

  it("returns inline PDF bytes with selectable text", async () => {
    const { applicationId } = await seed();
    const result = await exportApplicationArtifact({
      userId: USER_ID,
      userEmail: EMAIL,
      applicationId,
      kind: "cv",
      format: "pdf",
    });

    expect(result.mode).toBe("inline");
    if (result.mode !== "inline") throw new Error("expected inline mode");

    expect(result.fileName).toBe("Ada-Lovelace-CV-Acme-Corp.pdf");
    expect(result.contentType).toBe("application/pdf");
    expect(result.ats.ok).toBe(true);
    expect(Buffer.from(result.bytes).subarray(0, 5).toString("latin1")).toBe(
      "%PDF-",
    );

    const text = await extractPdfText(result.bytes);
    expect(text).toContain("Ada Lovelace");
    expect(text).toContain("Built the onboarding flow at Acme Corp.");
  });

  it("returns copyable cover letter text and audits it", async () => {
    const { applicationId } = await seed();
    const result = await exportApplicationArtifact({
      userId: USER_ID,
      userEmail: EMAIL,
      applicationId,
      kind: "cover_letter",
      format: "text",
    });

    expect(result.mode).toBe("text");
    if (result.mode !== "text") throw new Error("expected text mode");

    expect(result.fileName).toBe("Ada-Lovelace-Cover-Letter-Acme-Corp.txt");
    expect(result.text).toContain("Dear Hiring Manager,");
    expect(result.text).toContain(
      "I am applying for the Frontend Engineer role at Acme Corp.",
    );
    expect(result.text).toContain("Sincerely,");
    expect(result.ats.ok).toBe(true);

    const events = await exportEvents();
    expect(events).toHaveLength(1);
    expect(events[0].metadata).toMatchObject({
      kind: "cover_letter",
      format: "text",
      mode: "text",
    });
  });
});

describe("export service — authorization and limits", () => {
  it("returns not_found for another user's application before reading artifacts", async () => {
    const { applicationId } = await seed();

    await expect(
      exportApplicationArtifact({
        userId: OTHER_USER,
        userEmail: "other@example.test",
        applicationId,
        kind: "cv",
        format: "docx",
      }),
    ).rejects.toMatchObject({ code: "not_found" });

    expect(await exportEvents()).toHaveLength(0);
  });

  it("enforces 30 exports per hour per user", async () => {
    const { applicationId } = await seed();

    for (let i = 0; i < EXPORT_RATE_LIMIT.limit; i += 1) {
      const result = await exportApplicationArtifact({
        userId: USER_ID,
        userEmail: EMAIL,
        applicationId,
        kind: "cv",
        format: "text",
      });
      expect(result.mode).toBe("text");
    }

    try {
      await exportApplicationArtifact({
        userId: USER_ID,
        userEmail: EMAIL,
        applicationId,
        kind: "cv",
        format: "text",
      });
      throw new Error("expected the 31st export to be rate limited");
    } catch (error) {
      expect(error).toBeInstanceOf(ExportError);
      expect((error as ExportError).code).toBe("rate_limited");
      expect((error as ExportError).retryAfterSeconds).toBeGreaterThan(0);
    }

    // The quota is per user, so another account is unaffected.
    const other = await ensureOtherApplication();
    const result = await exportApplicationArtifact({
      userId: OTHER_USER,
      userEmail: "other@example.test",
      applicationId: other,
      kind: "cv",
      format: "text",
    });
    expect(result.mode).toBe("text");

    resetRateLimits();
    const afterReset = await exportApplicationArtifact({
      userId: USER_ID,
      userEmail: EMAIL,
      applicationId,
      kind: "cv",
      format: "text",
    });
    expect(afterReset.mode).toBe("text");
  });

  it("uses a five-minute signed URL lifetime constant", () => {
    expect(EXPORT_URL_TTL_SECONDS).toBe(300);
  });
});

async function ensureOtherApplication(): Promise<string> {
  const { id: jobId } = await upsertPastedJob(OTHER_USER, {
    title: "Frontend Engineer",
    company: "Acme Corp",
    location: "Remote",
    sourceUrl: "https://example.test/jobs/frontend-other",
    workMode: "remote",
    descriptionText: "Build accessible interfaces with React and TypeScript.",
  });
  const application = await createApplication(OTHER_USER, jobId);
  await saveArtifact(application.id, "cv", "json", RESUME, CLEAN_REPORT);
  return application.id;
}
