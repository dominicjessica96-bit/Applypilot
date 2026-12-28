import { eq } from "drizzle-orm";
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

import { GET } from "@/app/api/account/export/route";
import { buildAccountExport } from "@/lib/account/export";
import { auditEvents } from "@/lib/db/schema";
import { saveArtifact } from "@/lib/repositories/artifacts";
import { createApplication } from "@/lib/repositories/applications";
import { recordAuditEvent } from "@/lib/repositories/audit";
import { upsertPreferences } from "@/lib/repositories/preferences";
import { createCvFile } from "@/lib/repositories/cv-files";
import { upsertPastedJob } from "@/lib/repositories/jobs";
import { ensureProfile, softDeleteProfile } from "@/lib/repositories/profiles";
import { resetRateLimits } from "@/lib/security/rate-limit";
import type { TailoredResume } from "@/lib/generation/types";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const USER_A = "export-user-a";
const USER_B = "export-user-b";
const EMAIL_A = "exporter@example.test";

const RESUME: TailoredResume = {
  headline: { text: "Product Engineer", evidenceFactIds: ["f1"] },
  sections: [],
  skills: [{ text: "TypeScript", evidenceFactIds: ["f2"] }],
};

async function seedUserA(): Promise<void> {
  await ensureProfile(USER_A, {
    fullName: "Ada Lovelace",
    phone: "+234 800 000 0000",
    links: { github: "https://github.com/ada" },
  });
  await upsertPreferences(USER_A, { titles: ["Frontend Engineer"] });
  const job = await upsertPastedJob(USER_A, {
    title: "Frontend Engineer",
    company: "Acme Corp",
    location: null,
    workMode: null,
    sourceUrl: "https://example.test/jobs/frontend",
    descriptionText: "React and TypeScript.",
  });
  const application = await createApplication(USER_A, job.id);
  await saveArtifact(application.id, "cv", "json", RESUME, {
    issues: [],
    canExport: true,
    blockingCount: 0,
    advisoryCount: 0,
  });
  await createCvFile(USER_A, {
    storagePath: `users/${USER_A}/secret-key.pdf`,
    originalName: "cv.pdf",
    mime: "application/pdf",
    sizeBytes: 1234,
    parseStatus: "parsed",
  });
  await recordAuditEvent({
    userId: USER_A,
    action: "profile.updated",
    metadata: { secretField: "not-leaked" },
  });
}

beforeEach(async () => {
  sessionMock.current = null;
  resetRateLimits();
  await setupTestDatabase();
  await createUser(USER_A, EMAIL_A);
  await createUser(USER_B, "other@example.test");
  await ensureProfile(USER_B, { fullName: "Other Person" });
  await seedUserA();
});

describe("account data export", () => {
  it("includes only the signed-in account's data and omits storage keys", async () => {
    const data = await buildAccountExport(USER_A);

    expect(data).not.toBeNull();
    const serialized = JSON.stringify(data);

    expect(data?.account.email).toBe(EMAIL_A);
    expect(data?.profile?.fullName).toBe("Ada Lovelace");
    expect(data?.preferences?.titles).toEqual(["Frontend Engineer"]);
    expect(data?.applications).toHaveLength(1);
    expect(data?.applications[0].artifacts).toHaveLength(1);
    expect(data?.cvFiles).toHaveLength(1);
    expect(data?.cvFiles[0].originalName).toBe("cv.pdf");

    expect(serialized).not.toContain("other@example.test");
    expect(serialized).not.toContain("Other Person");
    expect(serialized).not.toContain(`users/${USER_A}/secret-key.pdf`);
    expect(serialized).not.toContain("password");
  });

  it("returns null for an unknown account", async () => {
    await expect(buildAccountExport("missing-user")).resolves.toBeNull();
  });
});

describe("GET /api/account/export", () => {
  it("requires a session", async () => {
    const response = await GET(
      new Request("http://localhost/api/account/export"),
    );

    expect(response.status).toBe(401);
  });

  it("rejects a closed account", async () => {
    await softDeleteProfile(USER_A);
    sessionMock.current = {
      user: { id: USER_A, email: EMAIL_A, name: "Ada" },
      session: { id: "s1" },
    };

    const response = await GET(
      new Request("http://localhost/api/account/export"),
    );

    expect(response.status).toBe(401);
  });

  it("returns a downloadable JSON document and records an audit event", async () => {
    sessionMock.current = {
      user: { id: USER_A, email: EMAIL_A, name: "Ada" },
      session: { id: "s1" },
    };

    const response = await GET(
      new Request("http://localhost/api/account/export", {
        headers: { "x-request-id": "req-export" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(response.headers.get("cache-control")).toBe("no-store");

    const body = await response.json();
    expect(body.account.email).toBe(EMAIL_A);
    expect(body.applications).toHaveLength(1);

    const events = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "account.data_exported"));
    expect(events).toHaveLength(1);
    expect(events[0].requestId).toBe("req-export");
    expect(events[0].metadata).toEqual({ applications: 1, cvFiles: 1 });
  });

  it("rate limits repeated exports", async () => {
    sessionMock.current = {
      user: { id: USER_A, email: EMAIL_A, name: "Ada" },
      session: { id: "s1" },
    };

    const request = () => new Request("http://localhost/api/account/export");

    for (let i = 0; i < 5; i += 1) {
      const ok = await GET(request());
      expect(ok.status).toBe(200);
    }

    const limited = await GET(request());
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
  });
});
