import { beforeEach, describe, expect, it } from "vitest";

import {
  EmptyProfileError,
  addFact,
  deleteFact,
  getLatestSnapshot,
  getCareerProfile,
  listFacts,
  replaceFacts,
  updateFact,
  verifyCareerProfile,
} from "@/lib/repositories/career-profiles";

import { createUser, setupTestDatabase } from "./helpers/db";

const ROLE = {
  kind: "experience" as const,
  title: "Frontend Engineer",
  organization: "Paystack",
  startDate: "Jan 2022",
  isCurrent: true,
  bullets: ["Rebuilt the dashboard"],
  sourceQuote: "Frontend Engineer | Paystack | Jan 2022 - Present",
  confidence: 0.8,
};

beforeEach(async () => {
  await setupTestDatabase();
  await createUser("user-a");
  await createUser("user-b");
});

describe("career profile facts", () => {
  it("stores a draft and returns it in a stable order", async () => {
    await replaceFacts("user-a", [
      ROLE,
      {
        kind: "skill",
        title: "TypeScript",
        bullets: [],
        sourceQuote: "TypeScript",
        confidence: 0.85,
      },
    ]);

    const facts = await listFacts("user-a");

    expect(facts).toHaveLength(2);
    expect(facts.map((fact) => fact.title)).toContain("Frontend Engineer");
    expect(facts.every((fact) => fact.verified === false)).toBe(true);
  });

  it("never exposes another account's facts", async () => {
    await replaceFacts("user-a", [ROLE]);

    expect(await listFacts("user-b")).toEqual([]);
  });

  it("keeps the source order of extracted facts", async () => {
    await replaceFacts("user-a", [
      { ...ROLE, title: "Most recent role" },
      { ...ROLE, title: "Older role", isCurrent: false },
      { kind: "education", title: "BSc Computer Science" },
      { kind: "skill", title: "TypeScript" },
    ]);

    expect((await listFacts("user-a")).map((fact) => fact.title)).toEqual([
      "Most recent role",
      "Older role",
      "BSc Computer Science",
      "TypeScript",
    ]);
  });

  it("refuses to update or delete a fact owned by someone else", async () => {
    const [factA] = await replaceFacts("user-a", [ROLE]);

    await expect(
      updateFact("user-b", factA.id, { title: "Hijacked" }),
    ).resolves.toBeNull();
    await expect(deleteFact("user-b", factA.id)).resolves.toBe(false);

    const [stillThere] = await listFacts("user-a");
    expect(stillThere.title).toBe("Frontend Engineer");
  });

  it("updates only the owner's fact and marks it unverified", async () => {
    const [fact] = await replaceFacts("user-a", [ROLE]);

    const updated = await updateFact("user-a", fact.id, {
      title: "Senior Frontend Engineer",
      bullets: ["Rebuilt the dashboard", "Mentored four engineers"],
    });

    expect(updated?.title).toBe("Senior Frontend Engineer");
    expect(updated?.verified).toBe(false);
  });

  it("adds and deletes facts for the owner", async () => {
    const fact = await addFact("user-a", {
      kind: "certification",
      title: "AWS Certified Cloud Practitioner",
    });

    expect((await listFacts("user-a")).length).toBe(1);
    await expect(deleteFact("user-a", fact.id)).resolves.toBe(true);
    expect(await listFacts("user-a")).toEqual([]);
  });

  it("refuses to verify an empty profile", async () => {
    await expect(verifyCareerProfile("user-a")).rejects.toBeInstanceOf(
      EmptyProfileError,
    );
  });

  it("freezes a snapshot and bumps the revision on verification", async () => {
    await replaceFacts("user-a", [ROLE]);

    const first = await verifyCareerProfile("user-a");

    expect(first.profile.status).toBe("verified");
    expect(first.profile.currentRevision).toBe(1);
    expect(first.snapshot.revision).toBe(1);
    expect(first.snapshot.snapshot).toMatchObject({
      revision: 1,
      facts: [expect.objectContaining({ title: "Frontend Engineer" })],
    });
    expect((await listFacts("user-a"))[0].verified).toBe(true);

    const [fact] = await listFacts("user-a");
    await updateFact("user-a", fact.id, { title: "Staff Engineer" });

    expect((await getCareerProfile("user-a"))?.status).toBe("draft");

    const second = await verifyCareerProfile("user-a");

    expect(second.profile.currentRevision).toBe(2);
    expect((await getLatestSnapshot("user-a"))?.revision).toBe(2);
  });
});
