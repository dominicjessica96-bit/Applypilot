import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.ADMIN_EMAILS = "admin@example.test, Owner@Example.Test";
  process.env.ADMIN_SECRET = "admin-secret-for-tests-1234";
});

const sessionMock = vi.hoisted(() => ({
  current: null as null | {
    user: { id: string; email: string; name: string };
    session: { id: string };
  },
}));

vi.mock("@/lib/session", () => ({
  getSession: async () => sessionMock.current,
}));

import { GET } from "@/app/api/admin/metrics/route";
import { getAdminMetrics } from "@/lib/admin/metrics";
import { careerProfiles, user } from "@/lib/db/schema";
import type { GroundingReport, TailoredResume } from "@/lib/generation/types";
import { saveArtifact } from "@/lib/repositories/artifacts";
import { createApplication } from "@/lib/repositories/applications";
import { recordAuditEvent } from "@/lib/repositories/audit";
import { addFact } from "@/lib/repositories/career-profiles";
import { createCvFile } from "@/lib/repositories/cv-files";
import { upsertPastedJob } from "@/lib/repositories/jobs";
import { ensureProfile, softDeleteProfile } from "@/lib/repositories/profiles";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const USER_A = "metrics-user-a";
const USER_B = "metrics-user-b";
const EMAIL_A = "ada@example.test";
const EMAIL_B = "grace@example.test";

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
      message: '"Google" is not in the evidence.',
      claimText: "Engineer at Google",
      evidenceFactIds: ["fact-1"],
    },
  ],
  canExport: false,
  blockingCount: 1,
  advisoryCount: 0,
};

const RESUME: TailoredResume = {
  headline: { text: "Product Engineer", evidenceFactIds: ["fact-1"] },
  sections: [],
  skills: [{ text: "TypeScript", evidenceFactIds: ["fact-1"] }],
};

async function seedData(): Promise<void> {
  await createUser(USER_A, EMAIL_A);
  await createUser(USER_B, EMAIL_B);

  // One verified user, one not yet verified.
  await db
    .update(user)
    .set({ emailVerified: false })
    .where(eq(user.id, USER_B));

  await ensureProfile(USER_A, { fullName: "Ada Lovelace" });
  await ensureProfile(USER_B, { fullName: "Grace Hopper" });
  await softDeleteProfile(USER_B);

  await addFact(USER_A, {
    kind: "experience",
    title: "Software Engineer",
    organization: "Acme Corp",
  });
  await addFact(USER_A, {
    kind: "skill",
    title: "TypeScript",
  });
  await db
    .update(careerProfiles)
    .set({ status: "verified", verifiedAt: new Date() })
    .where(eq(careerProfiles.userId, USER_A));

  await createCvFile(USER_A, {
    storagePath: `users/${USER_A}/cv.pdf`,
    originalName: "cv.pdf",
    mime: "application/pdf",
    sizeBytes: 1024,
    parseStatus: "parsed",
  });

  const job = await upsertPastedJob(USER_A, {
    title: "Frontend Engineer",
    company: "Acme Corp",
    location: null,
    sourceUrl: "https://example.test/jobs/frontend",
    workMode: null,
    descriptionText: "React and TypeScript.",
  });
  const application = await createApplication(USER_A, job.id);
  await saveArtifact(application.id, "cv", "json", RESUME, CLEAN_REPORT);
  await saveArtifact(
    application.id,
    "cover_letter",
    "json",
    {
      greeting: "Dear Hiring Manager,",
      paragraphs: [{ text: "Engineer at Google", evidenceFactIds: ["fact-1"] }],
      closing: "Sincerely,",
    },
    BLOCKED_REPORT,
  );

  await recordAuditEvent({ userId: USER_A, action: "artifact.exported" });
  await recordAuditEvent({ userId: USER_A, action: "account.data_exported" });
}

beforeEach(async () => {
  sessionMock.current = null;
  await setupTestDatabase();
});

describe("getAdminMetrics", () => {
  it("returns real aggregate counts with no personal data", async () => {
    await seedData();

    const metrics = await getAdminMetrics();

    expect(metrics.users).toEqual({
      total: 2,
      verified: 1,
      deleted: 1,
      newLast7Days: 2,
    });
    expect(metrics.career).toEqual({
      verifiedProfiles: 1,
      facts: 2,
      cvFiles: 1,
    });
    expect(metrics.jobs).toEqual({
      active: 1,
      total: 1,
      matchAnalyses: 0,
    });
    expect(metrics.applications).toEqual({
      total: 1,
      byStatus: { saved: 1 },
      artifacts: 2,
      blockedArtifacts: 1,
      exports: 1,
      dataExports: 1,
    });
    expect(Number.isNaN(Date.parse(metrics.generatedAt))).toBe(false);

    const serialized = JSON.stringify(metrics);
    expect(serialized).not.toContain(EMAIL_A);
    expect(serialized).not.toContain(EMAIL_B);
    expect(serialized).not.toContain("Ada Lovelace");
    expect(serialized).not.toContain("Grace Hopper");
  });

  it("returns zeros on an empty database", async () => {
    const metrics = await getAdminMetrics();

    expect(metrics.users.total).toBe(0);
    expect(metrics.career.facts).toBe(0);
    expect(metrics.applications.total).toBe(0);
    expect(metrics.applications.byStatus).toEqual({});
  });
});

describe("GET /api/admin/metrics", () => {
  function request(authorization?: string): Request {
    return new Request("http://localhost/api/admin/metrics", {
      headers: authorization ? { authorization } : {},
    });
  }

  it("rejects anonymous callers", async () => {
    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects a signed-in non-admin", async () => {
    await createUser(USER_A, EMAIL_A);
    sessionMock.current = {
      user: { id: USER_A, email: EMAIL_A, name: "Ada" },
      session: { id: "s1" },
    };

    const response = await GET(request());

    expect(response.status).toBe(401);
  });

  it("allows an admin session listed in ADMIN_EMAILS (case-insensitive)", async () => {
    await seedData();
    sessionMock.current = {
      user: { id: "admin", email: "owner@example.test", name: "Owner" },
      session: { id: "s1" },
    };

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.users.total).toBe(2);
  });

  it("allows a machine caller with the correct bearer secret", async () => {
    await seedData();

    const ok = await GET(request("Bearer admin-secret-for-tests-1234"));
    expect(ok.status).toBe(200);
    await expect(ok.json()).resolves.toMatchObject({
      applications: { total: 1, exports: 1 },
    });

    const wrong = await GET(request("Bearer wrong-secret-for-tests-0000"));
    expect(wrong.status).toBe(401);
  });

  it("rejects a secret with a different length", async () => {
    const response = await GET(request("Bearer short"));

    expect(response.status).toBe(401);
  });
});
