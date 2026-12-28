import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { transitionApplicationStatus } from "@/lib/applications/service";
import { allowedNextStatuses } from "@/lib/applications/status";
import { applications, auditEvents } from "@/lib/db/schema";
import type { GroundingReport, TailoredResume } from "@/lib/generation/types";
import { saveArtifact } from "@/lib/repositories/artifacts";
import {
  InvalidStatusTransitionError,
  createApplication,
  getApplication,
  listApplicationsWithJob,
  updateApplicationNotes,
  updateApplicationStatus,
} from "@/lib/repositories/applications";
import { listApplicationTimeline } from "@/lib/repositories/audit";
import { upsertPastedJob } from "@/lib/repositories/jobs";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const USER_A = "user-a";
const USER_B = "user-b";

const CLEAN_REPORT: GroundingReport = {
  issues: [],
  canExport: true,
  blockingCount: 0,
  advisoryCount: 0,
};

const RESUME: TailoredResume = {
  headline: { text: "Product Engineer", evidenceFactIds: ["f1"] },
  sections: [],
  skills: [],
};

async function makeJob(userId: string, company = "Acme Corp"): Promise<string> {
  const { id } = await upsertPastedJob(userId, {
    title: "Frontend Engineer",
    company,
    location: "Remote",
    sourceUrl: `https://example.test/jobs/${userId}-${company}`,
    workMode: "remote",
    descriptionText: "Build accessible interfaces with React.",
  });
  return id;
}

beforeEach(async () => {
  await setupTestDatabase();
  await createUser(USER_A);
  await createUser(USER_B);
});

describe("duplicate application prevention", () => {
  it("returns the existing row instead of creating a duplicate", async () => {
    const jobId = await makeJob(USER_A);

    const first = await createApplication(USER_A, jobId);
    const second = await createApplication(USER_A, jobId);
    const third = await createApplication(USER_A, jobId);

    expect(second.id).toBe(first.id);
    expect(third.id).toBe(first.id);

    const rows = await db
      .select()
      .from(applications)
      .where(
        and(eq(applications.userId, USER_A), eq(applications.jobId, jobId)),
      );
    expect(rows).toHaveLength(1);

    const createdEvents = await db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.action, "application.created"),
          eq(auditEvents.recordId, first.id),
        ),
      );
    expect(createdEvents).toHaveLength(1);
  });

  it("still allows two different users to track the same job", async () => {
    const jobId = await makeJob(USER_A);
    const a = await createApplication(USER_A, jobId);
    const b = await createApplication(USER_B, jobId);

    expect(a.id).not.toBe(b.id);
  });
});

describe("status state machine", () => {
  it("moves through the allowed path and records appliedAt once", async () => {
    const jobId = await makeJob(USER_A);
    const application = await createApplication(USER_A, jobId);

    expect(application.appliedAt).toBeNull();

    const preparing = await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "preparing",
    });
    expect(preparing?.status).toBe("preparing");

    const ready = await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "ready",
    });
    expect(ready?.status).toBe("ready");

    const applied = await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "applied",
    });
    expect(applied?.status).toBe("applied");
    expect(applied?.appliedAt).toBeInstanceOf(Date);

    const appliedAt = applied?.appliedAt?.getTime();

    const interview = await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "interview",
    });
    expect(interview?.appliedAt?.getTime()).toBe(appliedAt);

    const offer = await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "offer",
    });
    expect(offer?.status).toBe("offer");
    expect(offer?.appliedAt?.getTime()).toBe(appliedAt);
  });

  it("rejects invalid transitions", async () => {
    const jobId = await makeJob(USER_A);
    const application = await createApplication(USER_A, jobId);

    await expect(
      updateApplicationStatus(USER_A, application.id, "applied"),
    ).rejects.toBeInstanceOf(InvalidStatusTransitionError);

    await expect(
      updateApplicationStatus(USER_A, application.id, "offer"),
    ).rejects.toBeInstanceOf(InvalidStatusTransitionError);

    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "preparing",
    });
    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "ready",
    });
    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "applied",
    });

    // An applied application cannot go backwards to ready.
    await expect(
      updateApplicationStatus(USER_A, application.id, "ready"),
    ).rejects.toBeInstanceOf(InvalidStatusTransitionError);

    // Withdrawing is terminal.
    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "withdrawn",
    });

    for (const next of [
      "saved",
      "preparing",
      "ready",
      "applied",
      "interview",
      "offer",
      "rejected",
    ] as const) {
      await expect(
        updateApplicationStatus(USER_A, application.id, next),
      ).rejects.toBeInstanceOf(InvalidStatusTransitionError);
    }
  });

  it("has no outgoing transitions from rejected or withdrawn", () => {
    expect(allowedNextStatuses("rejected")).toEqual([]);
    expect(allowedNextStatuses("withdrawn")).toEqual([]);
    expect(allowedNextStatuses("offer")).toEqual(["withdrawn"]);
  });

  it("scopes transitions to the owner", async () => {
    const jobId = await makeJob(USER_A);
    const application = await createApplication(USER_A, jobId);

    expect(
      await transitionApplicationStatus({
        userId: USER_B,
        applicationId: application.id,
        status: "preparing",
      }),
    ).toBeNull();

    expect(await getApplication(USER_B, application.id)).toBeNull();
    expect((await getApplication(USER_A, application.id))?.status).toBe(
      "saved",
    );
  });
});

describe("application timeline", () => {
  it("records created and status changes from audit events", async () => {
    const jobId = await makeJob(USER_A);
    const application = await createApplication(USER_A, jobId);

    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "preparing",
      requestId: "req-1",
    });
    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "ready",
      requestId: "req-2",
    });
    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "withdrawn",
      requestId: "req-3",
    });

    const timeline = await listApplicationTimeline(USER_A, application.id);
    const actions = timeline.map((event) => event.action);

    expect(actions).toEqual([
      "application.status_changed",
      "application.status_changed",
      "application.status_changed",
      "application.created",
    ]);

    const latest = timeline[0];
    expect(latest.recordType).toBe("application");
    expect(latest.recordId).toBe(application.id);
    expect(latest.requestId).toBe("req-3");
    expect(latest.metadata).toEqual({ from: "ready", to: "withdrawn" });

    expect(timeline[1].metadata).toEqual({ from: "preparing", to: "ready" });
    expect(timeline[2].metadata).toEqual({ from: "saved", to: "preparing" });
  });

  it("does not add a timeline entry when the status is unchanged", async () => {
    const jobId = await makeJob(USER_A);
    const application = await createApplication(USER_A, jobId);

    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "saved",
    });

    const timeline = await listApplicationTimeline(USER_A, application.id);
    expect(timeline).toHaveLength(1);
    expect(timeline[0].action).toBe("application.created");
  });

  it("never exposes another user's timeline", async () => {
    const jobId = await makeJob(USER_A);
    const application = await createApplication(USER_A, jobId);
    await transitionApplicationStatus({
      userId: USER_A,
      applicationId: application.id,
      status: "preparing",
    });

    expect(await listApplicationTimeline(USER_B, application.id)).toHaveLength(
      0,
    );
  });
});

describe("application notes", () => {
  it("saves trimmed notes and clears blanks to null", async () => {
    const jobId = await makeJob(USER_A);
    const application = await createApplication(USER_A, jobId);

    const saved = await updateApplicationNotes(
      USER_A,
      application.id,
      "  Recruiter: Ada. Follow up Monday.  ",
    );
    expect(saved?.notes).toBe("Recruiter: Ada. Follow up Monday.");

    const cleared = await updateApplicationNotes(USER_A, application.id, "   ");
    expect(cleared?.notes).toBeNull();
  });

  it("cannot edit another user's notes", async () => {
    const jobId = await makeJob(USER_A);
    const application = await createApplication(USER_A, jobId);
    await updateApplicationNotes(USER_A, application.id, "Private note");

    expect(
      await updateApplicationNotes(USER_B, application.id, "Hijacked"),
    ).toBeNull();
    expect((await getApplication(USER_A, application.id))?.notes).toBe(
      "Private note",
    );
  });
});

describe("applications list with job details", () => {
  it("joins job info and counts every artifact revision", async () => {
    const jobId = await makeJob(USER_A, "Acme Corp");
    const application = await createApplication(USER_A, jobId);

    await saveArtifact(application.id, "cv", "json", RESUME, CLEAN_REPORT);
    await saveArtifact(application.id, "cv", "json", RESUME, CLEAN_REPORT);
    await saveArtifact(
      application.id,
      "cover_letter",
      "json",
      {
        greeting: "Dear Hiring Manager,",
        paragraphs: [],
        closing: "Sincerely,",
      },
      CLEAN_REPORT,
    );

    const list = await listApplicationsWithJob(USER_A);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: application.id,
      jobTitle: "Frontend Engineer",
      jobCompany: "Acme Corp",
      jobLocation: "Remote",
      jobSourceUrl: `https://example.test/jobs/${USER_A}-Acme Corp`,
      artifactCount: 3,
    });

    expect(await listApplicationsWithJob(USER_B)).toHaveLength(0);
  });
});
