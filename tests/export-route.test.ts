import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionMock = vi.hoisted(() => ({
  current: null as null | {
    user: { id: string; email: string; name: string };
    session: { id: string };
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

const USER_ID = "route-user";
const OTHER_USER = "route-other";
const EMAIL = "route@example.test";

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
      evidenceFactIds: ["f1"],
    },
  ],
  canExport: false,
  blockingCount: 1,
  advisoryCount: 0,
};

const RESUME: TailoredResume = {
  headline: { text: "Product Engineer", evidenceFactIds: ["f1"] },
  sections: [],
  skills: [{ text: "TypeScript", evidenceFactIds: ["f2"] }],
};

async function seed(input?: {
  user?: string;
  withArtifact?: boolean;
  report?: GroundingReport;
}): Promise<string> {
  const userId = input?.user ?? USER_ID;
  await ensureProfile(userId, { fullName: "Ada Lovelace" });
  const job = await upsertPastedJob(userId, {
    title: "Frontend Engineer",
    company: "Acme Corp",
    location: null,
    workMode: null,
    sourceUrl: "https://example.test/jobs/frontend",
    descriptionText: "React and TypeScript.",
  });
  const application = await createApplication(userId, job.id);

  if (input?.withArtifact ?? true) {
    await saveArtifact(
      application.id,
      "cv",
      "json",
      RESUME,
      input?.report ?? CLEAN_REPORT,
    );
  }

  return application.id;
}

function request(input: {
  applicationId: string;
  body?: unknown;
  headers?: Record<string, string>;
}): Request {
  return new Request(
    `http://localhost/api/applications/${input.applicationId}/export`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "sec-fetch-site": "same-origin",
        ...input.headers,
      },
      body: input.body === undefined ? undefined : JSON.stringify(input.body),
    },
  );
}

function params(applicationId: string) {
  return { params: Promise.resolve({ applicationId }) };
}

beforeEach(async () => {
  sessionMock.current = null;
  resetRateLimits();
  await setupTestDatabase();
  await createUser(USER_ID, EMAIL);
  await createUser(OTHER_USER, "other@example.test");
  sessionMock.current = {
    user: { id: USER_ID, email: EMAIL, name: "Ada" },
    session: { id: "s1" },
  };
});

describe("export route", () => {
  it("rejects cross-origin requests with 403", async () => {
    const applicationId = await seed();

    const response = await POST(
      request({
        applicationId,
        body: { kind: "cv", format: "text" },
        headers: {
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
        },
      }),
      params(applicationId),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "forbidden_origin",
    });
  });

  it("requires a session", async () => {
    const applicationId = await seed();
    sessionMock.current = null;

    const response = await POST(
      request({ applicationId, body: { kind: "cv", format: "text" } }),
      params(applicationId),
    );

    expect(response.status).toBe(401);
  });

  it("validates the body and application id", async () => {
    const applicationId = await seed();

    const badBody = await POST(
      request({ applicationId, body: { kind: "cv", format: "exe" } }),
      params(applicationId),
    );
    expect(badBody.status).toBe(400);

    const badId = await POST(
      request({
        applicationId: "not-a-uuid",
        body: { kind: "cv", format: "text" },
      }),
      params("not-a-uuid"),
    );
    expect(badId.status).toBe(404);
  });

  it("returns 404 for another user's application", async () => {
    const otherApplicationId = await seed({ user: OTHER_USER });

    const response = await POST(
      request({
        applicationId: otherApplicationId,
        body: { kind: "cv", format: "text" },
      }),
      params(otherApplicationId),
    );

    expect(response.status).toBe(404);
  });

  it("returns 409 when the artifact is missing or export is blocked", async () => {
    const missing = await seed({ withArtifact: false });
    const missingResponse = await POST(
      request({ applicationId: missing, body: { kind: "cv", format: "text" } }),
      params(missing),
    );
    expect(missingResponse.status).toBe(409);
    await expect(missingResponse.json()).resolves.toMatchObject({
      error: "artifact_missing",
    });

    const blocked = await seed({ report: BLOCKED_REPORT });
    const blockedResponse = await POST(
      request({ applicationId: blocked, body: { kind: "cv", format: "text" } }),
      params(blocked),
    );
    expect(blockedResponse.status).toBe(409);
    await expect(blockedResponse.json()).resolves.toMatchObject({
      error: "export_blocked",
      blockingCount: 1,
    });
  });

  it("returns copyable text in text mode", async () => {
    const applicationId = await seed();

    const response = await POST(
      request({ applicationId, body: { kind: "cv", format: "text" } }),
      params(applicationId),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.mode).toBe("text");
    expect(body.text.toUpperCase()).toContain("ADA LOVELACE");
  });

  it("returns inline bytes when storage is not configured", async () => {
    const applicationId = await seed();

    const response = await POST(
      request({ applicationId, body: { kind: "cv", format: "docx" } }),
      params(applicationId),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("wordprocessingml");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    const buffer = await response.arrayBuffer();
    expect(buffer.byteLength).toBeGreaterThan(1000);
  });

  it("returns 429 with Retry-After after the export quota is consumed", async () => {
    const applicationId = await seed();

    for (let i = 0; i < 30; i += 1) {
      const response = await POST(
        request({ applicationId, body: { kind: "cv", format: "text" } }),
        params(applicationId),
      );
      expect(response.status).toBe(200);
    }

    const limited = await POST(
      request({ applicationId, body: { kind: "cv", format: "text" } }),
      params(applicationId),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
  });
});
