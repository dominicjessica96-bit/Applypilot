import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { applications, jobs } from "@/lib/db/schema";
import { updateApplicationStatus } from "@/lib/repositories/applications";
import {
  expireJobs,
  getJobForUser,
  listActiveCatalogJobs,
  listPastedJobs,
  listSavedJobs,
  removeSavedJob,
  saveJobForUser,
  upsertImportedJob,
  upsertPastedJob,
} from "@/lib/repositories/jobs";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const imported = {
  title: "Frontend Engineer",
  company: "Acme",
  sourceUrl: "https://example.test/jobs/1",
  location: "Remote, Nigeria",
  workMode: "remote" as const,
  employmentType: "Full-time",
  seniority: "Senior",
  descriptionText: "Build accessible interfaces with React.",
  sourceName: "Remotive",
  sourceTermsUrl: "https://remotive.com/terms",
  postedAt: new Date("2026-11-20T00:00:00.000Z"),
  expiresAt: new Date("2026-12-20T00:00:00.000Z"),
};

const pasted = {
  title: "Operations Lead",
  company: "Initech",
  location: "Lagos",
  sourceUrl: "https://example.test/pasted/1",
  workMode: "hybrid" as const,
  descriptionText: "Run the Lagos office and report to the founders.",
};

beforeEach(async () => {
  await setupTestDatabase();
  await createUser("user-a");
  await createUser("user-b");
});

describe("job catalog", () => {
  it("imports idempotently and updates the existing row", async () => {
    const first = await upsertImportedJob(imported);
    const second = await upsertImportedJob({
      ...imported,
      location: "Worldwide",
    });

    expect(first.status).toBe("created");
    expect(second.status).toBe("updated");
    expect(second.id).toBe(first.id);

    const catalog = await listActiveCatalogJobs();

    expect(catalog).toHaveLength(1);
    expect(catalog[0]).toMatchObject({
      id: first.id,
      location: "Worldwide",
      sourceName: "Remotive",
    });
  });

  it("keeps a pasted job out of the shared catalog and other users' feeds", async () => {
    const catalogJob = await upsertImportedJob(imported);
    const pastedJob = await upsertPastedJob("user-a", pasted);

    expect((await listActiveCatalogJobs()).map((job) => job.id)).toEqual([
      catalogJob.id,
    ]);

    expect((await listPastedJobs("user-a")).map((job) => job.id)).toEqual([
      pastedJob.id,
    ]);
    expect(await listPastedJobs("user-b")).toEqual([]);

    expect(await getJobForUser("user-a", pastedJob.id)).not.toBeNull();
    expect(await getJobForUser("user-b", pastedJob.id)).toBeNull();
  });

  it("updates the same private row when the same paste is repeated", async () => {
    const first = await upsertPastedJob("user-a", pasted);
    const second = await upsertPastedJob("user-a", pasted);

    expect(second.id).toBe(first.id);
    expect(await listPastedJobs("user-a")).toHaveLength(1);
  });

  it("expires only postings past their expiry date", async () => {
    const due = await upsertImportedJob({
      ...imported,
      title: "Due role",
      sourceUrl: "https://example.test/jobs/due",
      expiresAt: new Date("2026-12-01T00:00:00.000Z"),
    });
    const later = await upsertImportedJob({
      ...imported,
      title: "Later role",
      sourceUrl: "https://example.test/jobs/later",
      expiresAt: new Date("2026-12-20T00:00:00.000Z"),
    });

    const expired = await expireJobs(new Date("2026-12-03T00:00:00.000Z"));

    expect(expired.map((job) => job.id)).toEqual([due.id]);

    const catalog = await listActiveCatalogJobs();
    expect(catalog.map((job) => job.id)).toEqual([later.id]);
  });
});

describe("saved jobs", () => {
  it("saves a visible job once per user", async () => {
    const job = await upsertImportedJob(imported);

    expect(await saveJobForUser("user-a", job.id)).toBe(true);
    expect(await saveJobForUser("user-a", job.id)).toBe(true);

    expect(await listSavedJobs("user-a")).toHaveLength(1);
    expect(await listSavedJobs("user-b")).toEqual([]);
  });

  it("refuses to save someone else's private paste", async () => {
    const job = await upsertPastedJob("user-a", pasted);

    expect(await saveJobForUser("user-b", job.id)).toBe(false);
    expect(await listSavedJobs("user-b")).toEqual([]);
  });

  it("unsaves only jobs still in the saved state", async () => {
    const job = await upsertImportedJob(imported);
    await saveJobForUser("user-a", job.id);

    const [row] = await db
      .select()
      .from(applications)
      .where(eq(applications.userId, "user-a"))
      .orderBy(desc(applications.updatedAt));

    await updateApplicationStatus("user-a", row.id, "preparing");

    expect(await removeSavedJob("user-a", job.id)).toBe(false);

    const remaining = await db
      .select()
      .from(applications)
      .where(eq(applications.userId, "user-a"));

    expect(remaining).toHaveLength(1);
    expect(await listSavedJobs("user-a")).toEqual([]);
  });

  it("removes a saved row on unsave", async () => {
    const job = await upsertImportedJob(imported);
    await saveJobForUser("user-a", job.id);

    expect(await removeSavedJob("user-b", job.id)).toBe(false);
    expect(await removeSavedJob("user-a", job.id)).toBe(true);
    expect(await listSavedJobs("user-a")).toEqual([]);

    const rows = await db.select().from(jobs).where(eq(jobs.id, job.id));
    expect(rows).toHaveLength(1);
  });
});
