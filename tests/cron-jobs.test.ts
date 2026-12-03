import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidateTag }));

import { GET } from "@/app/api/cron/jobs/route";
import { jobs } from "@/lib/db/schema";
import { upsertImportedJob } from "@/lib/repositories/jobs";

import { db, setupTestDatabase } from "./helpers/db";

const SECRET = "a-sufficiently-long-cron-secret";
const originalSecret = process.env.CRON_SECRET;

beforeEach(async () => {
  await setupTestDatabase();
  revalidateTag.mockClear();
  delete process.env.CRON_SECRET;
});

afterEach(() => {
  if (originalSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalSecret;
  }
});

function request(authorization?: string): Request {
  return new Request("http://localhost/api/cron/jobs", {
    headers: authorization ? { authorization } : {},
  });
}

async function addJob(expiresAt: Date): Promise<string> {
  const job = await upsertImportedJob({
    title: "Expiring role",
    company: "Acme",
    sourceUrl: "https://example.test/jobs/expiring",
    location: "Remote",
    workMode: "remote",
    employmentType: "Full-time",
    seniority: null,
    descriptionText: "A role that is about to close.",
    sourceName: "Remotive",
    sourceTermsUrl: "https://remotive.com/terms",
    postedAt: new Date("2026-11-01T00:00:00.000Z"),
    expiresAt,
  });

  return job.id;
}

describe("cron jobs route", () => {
  it("stays closed when no secret is configured", async () => {
    const jobId = await addJob(new Date(Date.now() - 60_000));

    const response = await GET(request(`Bearer ${SECRET}`));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
    expect(revalidateTag).not.toHaveBeenCalled();

    const [row] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(row.status).toBe("active");
  });

  it("rejects the wrong bearer token", async () => {
    process.env.CRON_SECRET = SECRET;

    const response = await GET(request("Bearer not-the-secret"));

    expect(response.status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("expires due postings and invalidates the catalog cache", async () => {
    process.env.CRON_SECRET = SECRET;
    const jobId = await addJob(new Date(Date.now() - 60_000));

    const response = await GET(request(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ expired: 1 });
    expect(revalidateTag).toHaveBeenCalledWith("jobs", "max");

    const [row] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(row.status).toBe("expired");
  });

  it("reports zero when there is nothing to expire", async () => {
    process.env.CRON_SECRET = SECRET;
    await addJob(new Date(Date.now() + 86_400_000));

    const response = await GET(request(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ expired: 0 });
    expect(revalidateTag).toHaveBeenCalledWith("jobs", "max");
  });
});
