import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { auditEvents, user } from "@/lib/db/schema";
import { purgeDeletedAccounts } from "@/lib/repositories/accounts";
import {
  InvalidStatusTransitionError,
  createApplication,
  getApplication,
  listApplications,
  updateApplicationStatus,
} from "@/lib/repositories/applications";
import { recordAuditEvent, listAuditEvents } from "@/lib/repositories/audit";
import {
  ensureCareerProfile,
  getCareerProfile,
} from "@/lib/repositories/career-profiles";
import {
  createCvFile,
  getCvFile,
  listCvFiles,
  softDeleteCvFile,
} from "@/lib/repositories/cv-files";
import {
  getPreferences,
  upsertPreferences,
} from "@/lib/repositories/preferences";
import {
  ensureProfile,
  getProfile,
  softDeleteProfile,
  updateProfile,
} from "@/lib/repositories/profiles";
import { jobs } from "@/lib/db/schema";

import { createUser, db, setupTestDatabase } from "./helpers/db";

beforeEach(async () => {
  await setupTestDatabase();
  await createUser("user-a");
  await createUser("user-b");
});

describe("profiles", () => {
  it("never returns another user's profile", async () => {
    await ensureProfile("user-a", { fullName: "Ada" });
    await ensureProfile("user-b", { fullName: "Bola" });

    expect((await getProfile("user-a"))?.fullName).toBe("Ada");
    expect((await getProfile("user-b"))?.fullName).toBe("Bola");
  });

  it("updates only the owner's row", async () => {
    await ensureProfile("user-a", { fullName: "Ada" });
    await ensureProfile("user-b", { fullName: "Bola" });

    await updateProfile("user-a", { fullName: "Ada Okafor" });

    expect((await getProfile("user-a"))?.fullName).toBe("Ada Okafor");
    expect((await getProfile("user-b"))?.fullName).toBe("Bola");
  });

  it("soft deletes only the owner's row", async () => {
    await ensureProfile("user-a");
    await ensureProfile("user-b");

    expect(await softDeleteProfile("user-a")).not.toBeNull();
    expect((await getProfile("user-a"))?.deletedAt).toBeInstanceOf(Date);
    expect((await getProfile("user-b"))?.deletedAt).toBeNull();
  });
});

describe("career profiles", () => {
  it("is unique per user and invisible to the other user", async () => {
    const first = await ensureCareerProfile("user-a");
    const second = await ensureCareerProfile("user-a");

    expect(second.id).toBe(first.id);
    expect(await getCareerProfile("user-b")).toBeNull();
  });
});

describe("cv files", () => {
  it("lists, reads, and deletes only the owner's files", async () => {
    const file = await createCvFile("user-a", {
      storagePath: "users/user-a/cv.pdf",
      originalName: "cv.pdf",
    });

    expect(await listCvFiles("user-b")).toHaveLength(0);
    expect(await getCvFile("user-b", file.id)).toBeNull();
    expect(await listCvFiles("user-a")).toHaveLength(1);

    expect(await softDeleteCvFile("user-b", file.id)).toBeNull();
    expect(await listCvFiles("user-a")).toHaveLength(1);

    expect(await softDeleteCvFile("user-a", file.id)).not.toBeNull();
    expect(await listCvFiles("user-a")).toHaveLength(0);
  });
});

describe("job preferences", () => {
  it("keeps each user's preferences separate", async () => {
    await upsertPreferences("user-a", {
      titles: ["Frontend Engineer"],
      workModes: ["remote"],
    });

    expect(await getPreferences("user-b")).toBeNull();

    await upsertPreferences("user-b", { titles: ["Backend Engineer"] });

    expect((await getPreferences("user-a"))?.titles).toEqual([
      "Frontend Engineer",
    ]);
    expect((await getPreferences("user-b"))?.titles).toEqual([
      "Backend Engineer",
    ]);
  });

  it("updates the existing row instead of duplicating it", async () => {
    await upsertPreferences("user-a", { titles: ["Designer"] });
    const updated = await upsertPreferences("user-a", {
      titles: ["Product Designer"],
    });

    expect(updated.titles).toEqual(["Product Designer"]);
    expect((await getPreferences("user-a"))?.titles).toEqual([
      "Product Designer",
    ]);
  });
});

describe("applications", () => {
  async function createJob(): Promise<string> {
    const [job] = await db
      .insert(jobs)
      .values({
        sourceUrl: "https://example.test/jobs/1",
        title: "Frontend Engineer",
        company: "Acme",
        dedupeKey: "acme-frontend-1",
      })
      .returning();

    return job.id;
  }

  it("scopes reads and updates to the owner", async () => {
    const jobId = await createJob();
    const application = await createApplication("user-a", jobId);

    expect(await listApplications("user-b")).toHaveLength(0);
    expect(await getApplication("user-b", application.id)).toBeNull();
    expect(
      await updateApplicationStatus("user-b", application.id, "preparing"),
    ).toBeNull();

    const moved = await updateApplicationStatus(
      "user-a",
      application.id,
      "preparing",
    );
    expect(moved?.status).toBe("preparing");
  });

  it("allows both users to track the same job independently", async () => {
    const jobId = await createJob();
    const first = await createApplication("user-a", jobId);
    const second = await createApplication("user-b", jobId);

    expect(second.id).not.toBe(first.id);
    expect(await listApplications("user-a")).toHaveLength(1);
    expect(await listApplications("user-b")).toHaveLength(1);

    const repeated = await createApplication("user-a", jobId);
    expect(repeated.id).toBe(first.id);
  });

  it("rejects an invalid status transition", async () => {
    const jobId = await createJob();
    const application = await createApplication("user-a", jobId);

    await expect(
      updateApplicationStatus("user-a", application.id, "applied"),
    ).rejects.toBeInstanceOf(InvalidStatusTransitionError);
  });
});

describe("account purge", () => {
  it("permanently removes only accounts past the cutoff", async () => {
    await ensureProfile("user-a");
    await ensureProfile("user-b");
    await recordAuditEvent({
      userId: "user-a",
      action: "account.delete_requested",
    });
    await softDeleteProfile("user-a");

    const result = await purgeDeletedAccounts(new Date(Date.now() + 60_000));

    expect(result.purged).toEqual(["user-a"]);
    expect(result.failed).toEqual([]);

    const users = await db.select().from(user);
    expect(users.map((row) => row.id)).toEqual(["user-b"]);

    expect(await getProfile("user-a")).toBeNull();
    expect(await getProfile("user-b")).not.toBeNull();

    const [event] = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "account.delete_requested"));

    expect(event.userId).toBeNull();
  });

  it("keeps a recent deletion request for the next run", async () => {
    await ensureProfile("user-a");
    await softDeleteProfile("user-a");

    const result = await purgeDeletedAccounts(new Date(Date.now() - 60_000));

    expect(result.purged).toEqual([]);
    expect(await getProfile("user-a")).not.toBeNull();
  });
});

describe("audit events", () => {
  it("returns only the requested user's events", async () => {
    await recordAuditEvent({
      userId: "user-a",
      action: "profile.updated",
    });
    await recordAuditEvent({
      userId: "user-b",
      action: "auth.sign_in",
    });
    await recordAuditEvent({
      userId: null,
      action: "system.startup",
    });

    const events = await listAuditEvents("user-a");

    expect(events).toHaveLength(1);
    expect(events[0].action).toBe("profile.updated");
    expect(events[0].userId).toBe("user-a");
  });
});
