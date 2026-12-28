import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const blobMocks = vi.hoisted(() => ({
  put: vi.fn(async () => {
    throw new Error("Blob storage unavailable for ada@example.test");
  }),
  issueSignedToken: vi.fn(),
  presignUrl: vi.fn(),
  get: vi.fn(),
  del: vi.fn(),
  list: vi.fn(),
}));

vi.mock("@vercel/blob", () => blobMocks);

vi.hoisted(() => {
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test_token";
});

const sessionMock = vi.hoisted(() => ({
  current: {
    user: { id: "storage-user", email: "ada@example.test", name: "Ada" },
    session: { id: "s1" },
  },
}));

vi.mock("@/lib/session", () => ({
  getSession: async () => sessionMock.current,
}));

import { POST } from "@/app/api/applications/[applicationId]/export/route";
import type { GroundingReport, TailoredResume } from "@/lib/generation/types";
import { saveArtifact } from "@/lib/repositories/artifacts";
import { createApplication } from "@/lib/repositories/applications";
import { upsertPastedJob } from "@/lib/repositories/jobs";
import { ensureProfile } from "@/lib/repositories/profiles";
import { resetRateLimits } from "@/lib/security/rate-limit";

import { createUser, setupTestDatabase } from "./helpers/db";

const USER_ID = "storage-user";

const CLEAN_REPORT: GroundingReport = {
  issues: [],
  canExport: true,
  blockingCount: 0,
  advisoryCount: 0,
};

const RESUME: TailoredResume = {
  headline: { text: "Product Engineer", evidenceFactIds: ["f1"] },
  sections: [],
  skills: [{ text: "TypeScript", evidenceFactIds: ["f2"] }],
};

beforeEach(async () => {
  vi.clearAllMocks();
  resetRateLimits();
  await setupTestDatabase();
  await createUser(USER_ID, "ada@example.test");
  await ensureProfile(USER_ID, { fullName: "Ada Lovelace" });
});

afterAll(() => {
  delete process.env.BLOB_READ_WRITE_TOKEN;
});

describe("export route — storage failure", () => {
  it("returns 503 storage_unavailable without leaking the provider message", async () => {
    const job = await upsertPastedJob(USER_ID, {
      title: "Frontend Engineer",
      company: "Acme Corp",
      location: null,
      workMode: null,
      sourceUrl: "https://example.test/jobs/frontend",
      descriptionText: "React and TypeScript.",
    });
    const application = await createApplication(USER_ID, job.id);
    await saveArtifact(application.id, "cv", "json", RESUME, CLEAN_REPORT);

    const response = await POST(
      new Request(
        `http://localhost/api/applications/${application.id}/export`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({ kind: "cv", format: "docx" }),
        },
      ),
      { params: Promise.resolve({ applicationId: application.id }) },
    );

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toBe("storage_unavailable");
    expect(JSON.stringify(body)).not.toContain("ada@example.test");
    expect(JSON.stringify(body)).not.toContain("Blob storage unavailable");
  });
});
