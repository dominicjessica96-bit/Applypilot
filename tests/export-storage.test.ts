import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const blobMocks = vi.hoisted(() => ({
  put: vi.fn(async () => ({
    url: "https://blob.test/uploaded",
    pathname: "uploaded",
  })),
  issueSignedToken: vi.fn(
    async (options: { pathname?: string; validUntil?: number }) => ({
      kind: "signed-token",
      options,
    }),
  ),
  presignUrl: vi.fn(
    async (
      token: { options?: { pathname?: string; validUntil?: number } },
      options: { pathname?: string; validUntil?: number },
    ) => ({
      presignedUrl: `https://blob.test/${String(options.pathname)}?validUntil=${String(options.validUntil)}`,
    }),
  ),
  get: vi.fn(),
  del: vi.fn(),
  list: vi.fn(),
}));

vi.mock("@vercel/blob", () => blobMocks);

// Runs before any import reads `process.env`, so `isStorageConfigured` is true
// for this file only. Every other test file deletes the token in setup.ts.
vi.hoisted(() => {
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test_token";
});

import { afterAll } from "vitest";

import { auditEvents } from "@/lib/db/schema";
import { exportApplicationArtifact } from "@/lib/exports/service";
import type { GroundingReport, TailoredResume } from "@/lib/generation/types";
import { saveArtifact } from "@/lib/repositories/artifacts";
import { createApplication } from "@/lib/repositories/applications";
import { upsertPastedJob } from "@/lib/repositories/jobs";
import { ensureProfile } from "@/lib/repositories/profiles";
import { resetRateLimits } from "@/lib/security/rate-limit";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const USER_ID = "user-a";
const EMAIL = "ada@example.test";

const CLEAN_REPORT: GroundingReport = {
  issues: [],
  canExport: true,
  blockingCount: 0,
  advisoryCount: 0,
};

const RESUME: TailoredResume = {
  headline: { text: "Product Engineer", evidenceFactIds: ["f1"] },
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

async function seed(): Promise<string> {
  await ensureProfile(USER_ID, { fullName: "Ada Lovelace" });
  const { id: jobId } = await upsertPastedJob(USER_ID, {
    title: "Frontend Engineer",
    company: "Acme Corp",
    location: "Remote",
    sourceUrl: "https://example.test/jobs/frontend",
    workMode: "remote",
    descriptionText: "Build accessible interfaces with React and TypeScript.",
  });
  const application = await createApplication(USER_ID, jobId);
  await saveArtifact(application.id, "cv", "json", RESUME, CLEAN_REPORT);
  return application.id;
}

beforeEach(async () => {
  vi.clearAllMocks();
  resetRateLimits();
  await setupTestDatabase();
  await createUser(USER_ID, EMAIL);
});

afterAll(() => {
  delete process.env.BLOB_READ_WRITE_TOKEN;
});

describe("export service — private storage", () => {
  it("uploads the export privately and returns a five-minute signed URL", async () => {
    const applicationId = await seed();
    const before = Date.now();

    const result = await exportApplicationArtifact({
      userId: USER_ID,
      userEmail: EMAIL,
      applicationId,
      kind: "cv",
      format: "docx",
    });

    expect(result.mode).toBe("signed_url");
    if (result.mode !== "signed_url") throw new Error("expected signed_url");

    expect(result.fileName).toBe("Ada-Lovelace-CV-Acme-Corp.docx");
    expect(result.expiresInSeconds).toBe(300);
    expect(result.url).toContain("validUntil=");

    const after = Date.now();
    const validUntil = Number(
      new URL(result.url).searchParams.get("validUntil"),
    );

    // Signed URL expires five minutes after signing, which happens sometime
    // between `before` and `after` (document rendering can take a second).
    expect(validUntil - before).toBeGreaterThanOrEqual(295_000);
    expect(validUntil - after).toBeLessThanOrEqual(300_000 + 1_000);

    const expiresAt = Date.parse(result.expiresAt);
    expect(expiresAt - before).toBeGreaterThanOrEqual(295_000);
    expect(expiresAt - after).toBeLessThanOrEqual(300_000 + 1_000);

    expect(blobMocks.put).toHaveBeenCalledTimes(1);
    const [pathname, body, putOptions] = blobMocks.put.mock
      .calls[0] as unknown as [string, unknown, Record<string, unknown>];
    expect(pathname.startsWith(`users/${USER_ID}/`)).toBe(true);
    expect(pathname.endsWith(".docx")).toBe(true);
    expect(Buffer.isBuffer(body)).toBe(true);
    expect(putOptions).toMatchObject({
      access: "private",
      contentType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      addRandomSuffix: false,
      allowOverwrite: false,
    });

    expect(blobMocks.issueSignedToken).toHaveBeenCalledTimes(1);
    const [tokenOptions] = blobMocks.issueSignedToken.mock
      .calls[0] as unknown as [
      { operations?: string[]; pathname?: string; validUntil?: number },
    ];
    expect(tokenOptions.operations).toEqual(["get"]);
    expect(tokenOptions.pathname).toBe(pathname);
    expect(Number(tokenOptions.validUntil) - after).toBeLessThanOrEqual(
      300_000 + 1_000,
    );

    const events = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "artifact.exported"));
    expect(events).toHaveLength(1);
    expect(events[0].metadata).toMatchObject({
      format: "docx",
      mode: "signed_url",
      applicationId,
    });
    expect(JSON.stringify(events[0].metadata)).not.toContain("validUntil");
  });

  it("keeps copy-as-text out of storage", async () => {
    const applicationId = await seed();

    const result = await exportApplicationArtifact({
      userId: USER_ID,
      userEmail: EMAIL,
      applicationId,
      kind: "cv",
      format: "text",
    });

    expect(result.mode).toBe("text");
    expect(blobMocks.put).not.toHaveBeenCalled();
    expect(blobMocks.presignUrl).not.toHaveBeenCalled();
  });
});
