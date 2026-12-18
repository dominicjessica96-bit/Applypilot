import { afterEach, describe, expect, it } from "vitest";

import {
  clearFixtures,
  getLastFixturePrompt,
  registerFixture,
} from "@/lib/ai/provider";
import type { FitAnalysisResult } from "@/lib/fit/types";
import type { GroundingFact } from "@/lib/generation/grounding";
import {
  GENERATION_PROMPT_VERSION,
  generateCoverLetter,
  generateResume,
  revalidateClaim,
  revalidateDocument,
} from "@/lib/generation/service";
import type { CoverLetter, TailoredResume } from "@/lib/generation/types";

/* ==========================================================================
   Fixtures
   ========================================================================== */

function makeFact(
  overrides: Partial<GroundingFact> & { id: string },
): GroundingFact {
  return {
    kind: "experience",
    title: "Software Engineer",
    organization: "Acme Corp",
    startDate: "2020-01",
    endDate: "2023-06",
    isCurrent: false,
    location: "Berlin",
    description: "Built internal tooling.",
    bullets: ["Led a team of 5 engineers", "Improved latency by 40%"],
    skills: ["TypeScript", "React"],
    sourceQuote: "Worked at Acme Corp 2020-2023.",
    ...overrides,
  };
}

const FACTS: GroundingFact[] = [
  makeFact({ id: "fact-1" }),
  makeFact({
    id: "fact-2",
    kind: "education",
    title: "BSc Computer Science",
    organization: "TU Berlin",
    startDate: "2016-09",
    endDate: "2020-01",
    bullets: [],
    skills: [],
    description: null,
    location: null,
  }),
];

const ANALYSIS = {
  criteria: [
    {
      id: "req-1",
      requirement: "TypeScript",
      kind: "skill",
      status: "supported",
      evidenceFactIds: ["fact-1"],
      note: "Matched.",
    },
  ],
  blockers: [],
  summary: {
    supported: 1,
    partial: 0,
    notEligible: 0,
    notEvidenced: 0,
    total: 1,
  },
  analyzerVersion: "test",
  computedAt: new Date().toISOString(),
} as unknown as FitAnalysisResult;

const CONTEXT = {
  jobTitle: "Frontend Engineer",
  jobDescription: "TypeScript React role at a product company.",
  facts: FACTS,
  analysis: ANALYSIS,
  candidateName: "Jane Doe",
};

/* A fully grounded resume the fixture can return. */
const GROUNDED_RESUME = {
  headline: {
    text: "Software Engineer at Acme Corp",
    evidenceFactIds: ["fact-1"],
  },
  summary: {
    text: "Engineer with TypeScript and React experience.",
    evidenceFactIds: ["fact-1"],
  },
  sections: [
    {
      heading: "Experience",
      items: [
        {
          text: "Led a team of 5 engineers at Acme Corp from 2020 to 2023.",
          evidenceFactIds: ["fact-1"],
        },
      ],
    },
    {
      heading: "Education",
      items: [
        {
          text: "BSc Computer Science from TU Berlin",
          evidenceFactIds: ["fact-2"],
        },
      ],
    },
  ],
  skills: [{ text: "TypeScript", evidenceFactIds: ["fact-1"] }],
};

/* A resume with a fabricated employer — grounding must block it. */
const UNGROUNDED_RESUME = {
  headline: {
    text: "Software Engineer at Google",
    evidenceFactIds: ["fact-1"],
  },
  sections: [],
  skills: [],
};

const GROUNDED_LETTER = {
  greeting: "Dear Hiring Manager,",
  paragraphs: [
    {
      text: "I led a team of 5 engineers at Acme Corp.",
      evidenceFactIds: ["fact-1"],
    },
  ],
  closing: "Sincerely, Jane Doe",
};

afterEach(() => {
  clearFixtures();
});

/* ==========================================================================
   Prompt version (governance — plan §21)
   ========================================================================== */

describe("generation prompt governance", () => {
  it("exposes a prompt version for audit", () => {
    expect(GENERATION_PROMPT_VERSION).toMatch(/^gen-v\d+$/);
  });
});

/* ==========================================================================
   generateResume — happy path
   ========================================================================== */

describe("generateResume", () => {
  it("returns grounded content with canExport true", async () => {
    registerFixture({
      match: "tailor a resume",
      response: JSON.stringify(GROUNDED_RESUME),
    });

    const result = await generateResume(CONTEXT);

    expect(result.groundingReport.canExport).toBe(true);
    expect(result.groundingReport.blockingCount).toBe(0);
    expect(result.repaired).toBe(false);
    expect(result.content.headline.text).toBe("Software Engineer at Acme Corp");
  });

  it("passes the job description and fact catalog to the model", async () => {
    registerFixture({
      match: "tailor a resume",
      response: JSON.stringify(GROUNDED_RESUME),
    });

    await generateResume(CONTEXT);

    const prompt = getLastFixturePrompt();
    expect(prompt).toContain("Frontend Engineer");
    expect(prompt).toContain("TypeScript React role");
    // Every fact ID must be offered to the model as citable evidence.
    expect(prompt).toContain("fact-1");
    expect(prompt).toContain("fact-2");
    // The grounding rules must be in the prompt.
    expect(prompt).toContain("evidenceFactIds");
    expect(prompt).toContain("hiring-chance language");
  });

  it("blocks a fabricated employer without a repair succeeding", async () => {
    // Fixture always returns the ungrounded version — repair gets the same.
    registerFixture({
      match: "tailor a resume",
      response: JSON.stringify(UNGROUNDED_RESUME),
    });

    const result = await generateResume(CONTEXT);

    expect(result.groundingReport.canExport).toBe(false);
    expect(result.groundingReport.blockingCount).toBeGreaterThan(0);
    expect(
      result.groundingReport.issues.some((i) => i.code === "entity-mismatch"),
    ).toBe(true);
  });

  it("repairs a grounding failure when the second response is clean", async () => {
    // First call returns ungrounded; repair call (contains "failed validation")
    // returns grounded.
    registerFixture({
      match: "failed validation",
      response: JSON.stringify(GROUNDED_RESUME),
    });
    registerFixture({
      match: "tailor a resume",
      response: JSON.stringify(UNGROUNDED_RESUME),
    });

    const result = await generateResume(CONTEXT);

    // Registry finds the FIRST match — "failed validation" is checked first
    // only if it appears in the prompt. The repair prompt contains both
    // markers, so ordering matters: register the repair entry first.
    expect(result.repaired).toBe(true);
    expect(result.groundingReport.canExport).toBe(true);
  });

  it("repairs invalid JSON with one schema-repair attempt", async () => {
    // Order matters: the registry returns the first matching entry, and each
    // repair prompt contains the original prompt text.
    registerFixture({
      match: "failed validation",
      response: JSON.stringify(GROUNDED_RESUME),
    });
    registerFixture({
      match: "not valid JSON",
      response: JSON.stringify(UNGROUNDED_RESUME),
    });
    registerFixture({
      match: "tailor a resume",
      response: "COMPLETE GARBAGE — NOT JSON AT ALL",
    });

    const result = await generateResume(CONTEXT);

    // Schema repair recovered, grounding repair fixed the fabricated employer.
    expect(result.repaired).toBe(true);
    expect(result.groundingReport.canExport).toBe(true);
  });

  it("throws when no fixture matches (deterministic failure)", async () => {
    await expect(generateResume(CONTEXT)).rejects.toThrow(
      /No fixture registered/,
    );
  });
});

/* ==========================================================================
   generateCoverLetter
   ========================================================================== */

describe("generateCoverLetter", () => {
  it("returns a grounded letter", async () => {
    registerFixture({
      match: "cover letter",
      response: JSON.stringify(GROUNDED_LETTER),
    });

    const result = await generateCoverLetter(CONTEXT);

    expect(result.groundingReport.canExport).toBe(true);
    expect(result.content.greeting).toBe("Dear Hiring Manager,");
    expect(result.content.paragraphs).toHaveLength(1);
  });

  it("blocks an ungrounded letter", async () => {
    registerFixture({
      match: "cover letter",
      response: JSON.stringify({
        greeting: "Dear Hiring Manager,",
        paragraphs: [
          {
            text: "I won a Nobel Prize in Physics.",
            evidenceFactIds: ["fact-1"],
          },
        ],
        closing: "Sincerely,",
      }),
    });

    const result = await generateCoverLetter(CONTEXT);

    expect(result.groundingReport.canExport).toBe(false);
  });
});

/* ==========================================================================
   Edit re-validation (workspace editing — plan §34)
   ========================================================================== */

describe("revalidateClaim", () => {
  it("accepts an edited claim that stays grounded", () => {
    const report = revalidateClaim(
      { text: "Software Engineer at Acme Corp", evidenceFactIds: ["fact-1"] },
      FACTS,
    );

    expect(report.canExport).toBe(true);
  });

  it("rejects an edited claim that introduces a new employer", () => {
    const report = revalidateClaim(
      { text: "Software Engineer at Meta", evidenceFactIds: ["fact-1"] },
      FACTS,
    );

    expect(report.canExport).toBe(false);
    expect(report.issues[0].code).toBe("entity-mismatch");
  });

  it("rejects an edited claim that drops its evidence", () => {
    const report = revalidateClaim(
      { text: "Anything I want", evidenceFactIds: [] },
      FACTS,
    );

    expect(report.canExport).toBe(false);
    expect(report.issues[0].code).toBe("missing-evidence");
  });
});

describe("revalidateDocument", () => {
  it("re-validates a full edited resume", () => {
    const edited: TailoredResume = {
      ...GROUNDED_RESUME,
      skills: [{ text: "Quantum Computing", evidenceFactIds: [] }],
    };

    const report = revalidateDocument(edited, FACTS);
    expect(report.canExport).toBe(false);
  });

  it("re-validates an edited cover letter", () => {
    const edited: CoverLetter = {
      ...GROUNDED_LETTER,
      paragraphs: [
        ...GROUNDED_LETTER.paragraphs,
        { text: "I graduated from Harvard.", evidenceFactIds: ["fact-2"] },
      ],
    };

    const report = revalidateDocument(edited, FACTS);
    expect(report.canExport).toBe(false);
    expect(report.issues.some((i) => i.message.includes("Harvard"))).toBe(true);
  });
});
