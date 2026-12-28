import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  deleteUserObjects: vi.fn(async () => 1),
  sendAccountDeletedEmail: vi.fn(async () => ({
    delivered: true,
    provider: "resend",
  })),
}));

vi.mock("@/lib/storage/blob", () => ({
  deleteUserObjects: mocks.deleteUserObjects,
  storageStatus: () => "configured",
}));

vi.mock("@/lib/email/auth-emails", () => ({
  sendAccountDeletedEmail: mocks.sendAccountDeletedEmail,
}));

import { auditEvents, user, verification } from "@/lib/db/schema";
import {
  purgeDeletedAccounts,
  sweepExpiredAuditEvents,
} from "@/lib/repositories/accounts";
import { recordAuditEvent } from "@/lib/repositories/audit";
import { createApplication } from "@/lib/repositories/applications";
import { upsertPastedJob } from "@/lib/repositories/jobs";
import { ensureProfile, softDeleteProfile } from "@/lib/repositories/profiles";
import { resetRateLimits } from "@/lib/security/rate-limit";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const USER_ID = "purge-user";
const EMAIL = "purge@example.test";

beforeEach(async () => {
  vi.clearAllMocks();
  resetRateLimits();
  await setupTestDatabase();
  await createUser(USER_ID, EMAIL);
  await ensureProfile(USER_ID, { fullName: "Purge Me" });
});

describe("account deletion purge", () => {
  it("removes storage files, rows, tokens, jobs, and sends a confirmation email", async () => {
    await softDeleteProfile(USER_ID);
    // Backdate the soft delete so it is past the retention cutoff.
    await db.execute(
      sql`update profiles set deleted_at = now() - interval '2 days' where id = ${USER_ID}`,
    );

    // A pasted job plus an application referencing it exercises the
    // application -> job restrict link.
    const job = await upsertPastedJob(USER_ID, {
      title: "Engineer",
      company: "Acme",
      location: null,
      workMode: null,
      sourceUrl: "https://example.test/job",
      descriptionText: "Build things.",
    });
    await createApplication(USER_ID, job.id);

    await db.insert(verification).values({
      id: "verify-1",
      identifier: EMAIL,
      value: "token-hash",
      expiresAt: new Date(Date.now() + 60_000),
    });

    const oldEvent = await recordAuditEvent({
      userId: USER_ID,
      action: "auth.sign_in",
    });
    await db.execute(
      sql`update audit_events set created_at = now() - interval '400 days' where id = ${oldEvent.id}`,
    );
    const recentEvent = await recordAuditEvent({
      userId: USER_ID,
      action: "profile.updated",
    });

    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const result = await purgeDeletedAccounts(cutoff);

    expect(result.purged).toEqual([USER_ID]);
    expect(result.failed).toEqual([]);
    expect(result.confirmationsSent).toBe(1);
    expect(mocks.deleteUserObjects).toHaveBeenCalledWith(USER_ID);
    expect(mocks.sendAccountDeletedEmail).toHaveBeenCalledWith({
      to: EMAIL,
      name: "User purge-user",
    });

    const remainingUsers = await db
      .select()
      .from(user)
      .where(eq(user.id, USER_ID));
    expect(remainingUsers).toHaveLength(0);

    const remainingVerification = await db
      .select()
      .from(verification)
      .where(eq(verification.identifier, EMAIL));
    expect(remainingVerification).toHaveLength(0);

    // Retention sweep removes audit rows older than the cutoff and keeps recent
    // ones, now detached from the deleted account.
    const deleted = await sweepExpiredAuditEvents(
      new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
    );
    expect(deleted).toBe(1);

    const remainingAudit = await db.select().from(auditEvents);
    const remainingIds = remainingAudit.map((event) => event.id);
    expect(remainingIds).toContain(recentEvent.id);
    expect(remainingIds).not.toContain(oldEvent.id);
    // Audit rows that survive account deletion are detached from the user.
    expect(remainingAudit.every((event) => event.userId === null)).toBe(true);
  });

  it("keeps the account when storage cleanup fails", async () => {
    await softDeleteProfile(USER_ID);
    mocks.deleteUserObjects.mockRejectedValueOnce(new Error("blob down"));

    const result = await purgeDeletedAccounts(new Date(Date.now() + 60_000));

    expect(result.purged).toEqual([]);
    expect(result.failed).toEqual([USER_ID]);
    expect(mocks.sendAccountDeletedEmail).not.toHaveBeenCalled();

    const stillThere = await db.select().from(user).where(eq(user.id, USER_ID));
    expect(stillThere).toHaveLength(1);
  });

  it("still purges the account when the confirmation email fails", async () => {
    await softDeleteProfile(USER_ID);
    mocks.sendAccountDeletedEmail.mockRejectedValueOnce(
      new Error("email provider down"),
    );

    const result = await purgeDeletedAccounts(new Date(Date.now() + 60_000));

    expect(result.purged).toEqual([USER_ID]);
    expect(result.confirmationsSent).toBe(0);
    const remaining = await db.select().from(user).where(eq(user.id, USER_ID));
    expect(remaining).toHaveLength(0);
  });
});
