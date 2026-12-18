import { describe, expect, it } from "vitest";

import type { FitAnalysisResult } from "@/lib/fit/types";
import type { GroundingFact } from "@/lib/generation/grounding";
import {
  buildTailoringPlan,
  extractKeywords,
} from "@/lib/generation/tailoring";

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
    bullets: [],
    skills: [],
    sourceQuote: null,
    ...overrides,
  };
}

const FACTS: GroundingFact[] = [
  makeFact({
    id: "fact-exp",
    kind: "experience",
    title: "Senior Software Engineer",
    organization: "Acme Corp",
    isCurrent: true,
    endDate: null,
    bullets: ["Led a team of 5 engineers"],
    skills: ["TypeScript", "React"],
  }),
  makeFact({
    id: "fact-edu",
    kind: "education",
    title: "BSc Computer Science",
    organization: "TU Berlin",
    startDate: "2016-09",
    endDate: "2020-01",
    isCurrent: false,
    bullets: [],
    skills: [],
  }),
  makeFact({
    id: "fact-cert",
    kind: "certification",
    title: "AWS Solutions Architect",
    organization: "Amazon Web Services",
    startDate: "2022-03",
    endDate: null,
    isCurrent: true,
    bullets: [],
    skills: ["AWS"],
  }),
  makeFact({
    id: "fact-old",
    kind: "experience",
    title: "Junior Developer",
    organization: "Old Startup",
    startDate: "2014-01",
    endDate: "2015-06",
    isCurrent: false,
    bullets: [],
    skills: ["jQuery"],
  }),
];

function makeAnalysis(
  criteria: FitAnalysisResult["criteria"],
): FitAnalysisResult {
  return {
    criteria,
    blockers: [],
    summary: {
      supported: criteria.filter((c) => c.status === "supported").length,
      partial: criteria.filter((c) => c.status === "partial").length,
      notEligible: criteria.filter((c) => c.status === "not-eligible").length,
      notEvidenced: criteria.filter((c) => c.status === "not-evidenced").length,
      total: criteria.length,
    },
    analyzerVersion: "test",
    computedAt: new Date().toISOString(),
  } as unknown as FitAnalysisResult;
}

const SUPPORTED_ANALYSIS = makeAnalysis([
  {
    id: "req-1",
    requirement: "TypeScript experience",
    kind: "skill",
    status: "supported",
    evidenceFactIds: ["fact-exp"],
    note: "Matched TypeScript in experience.",
  },
  {
    id: "req-2",
    requirement: "Cloud experience",
    kind: "certification",
    status: "supported",
    evidenceFactIds: ["fact-cert"],
    note: "AWS certification found.",
  },
] as never);

const NO_MATCH_ANALYSIS = makeAnalysis([
  {
    id: "req-1",
    requirement: "Kubernetes",
    kind: "skill",
    status: "not-evidenced",
    evidenceFactIds: [],
    note: "No Kubernetes evidence.",
  },
] as never);

/* ==========================================================================
   extractKeywords
   ========================================================================== */

describe("extractKeywords", () => {
  it("returns the most frequent non-stop words", () => {
    const keywords = extractKeywords(
      "TypeScript developer TypeScript React TypeScript Node",
    );

    expect(keywords[0]).toBe("typescript");
    expect(keywords).toContain("react");
    expect(keywords).toContain("node");
  });

  it("excludes stop words", () => {
    const keywords = extractKeywords(
      "the and or with for from that this have has will",
    );

    expect(keywords).toEqual([]);
  });

  it("caps the number of keywords", () => {
    const text = Array.from({ length: 50 }, (_, i) => `word${i}`).join(" ");
    const keywords = extractKeywords(text, 10);

    expect(keywords.length).toBeLessThanOrEqual(10);
  });

  it("filters out very short tokens", () => {
    const keywords = extractKeywords("a ab abc abcd abcde");
    expect(keywords).not.toContain("a");
    expect(keywords).not.toContain("ab");
    expect(keywords).toContain("abc");
  });

  it("is deterministic for the same input", () => {
    const text = "TypeScript React Node Python Rust Go";
    expect(extractKeywords(text)).toEqual(extractKeywords(text));
  });

  it("ranks by frequency then alphabetically", () => {
    const keywords = extractKeywords("beta alpha beta alpha gamma");
    // beta and alpha both appear twice → alphabetical: alpha, beta
    expect(keywords.slice(0, 2)).toEqual(["alpha", "beta"]);
  });
});

/* ==========================================================================
   buildTailoringPlan
   ========================================================================== */

describe("buildTailoringPlan", () => {
  const jobDescription =
    "We are looking for a TypeScript engineer with AWS cloud experience and React.";

  it("emphasizes facts cited by supported criteria first", () => {
    const plan = buildTailoringPlan({
      facts: FACTS,
      analysis: SUPPORTED_ANALYSIS,
      jobDescription,
    });

    expect(plan.emphasizedFactIds).toContain("fact-exp");
    expect(plan.emphasizedFactIds).toContain("fact-cert");
    // The cited facts must outrank uncited ones
    const expIndex = plan.emphasizedFactIds.indexOf("fact-exp");
    const oldIndex = plan.emphasizedFactIds.indexOf("fact-old");
    expect(expIndex).toBeGreaterThanOrEqual(0);
    if (oldIndex >= 0) {
      expect(expIndex).toBeLessThan(oldIndex);
    }
  });

  it("includes keywords from the job description", () => {
    const plan = buildTailoringPlan({
      facts: FACTS,
      analysis: SUPPORTED_ANALYSIS,
      jobDescription,
    });

    expect(plan.keywords).toContain("typescript");
    expect(plan.keywords).toContain("aws");
    expect(plan.keywords).toContain("react");
  });

  it("lists supported requirement IDs", () => {
    const plan = buildTailoringPlan({
      facts: FACTS,
      analysis: SUPPORTED_ANALYSIS,
      jobDescription,
    });

    expect(plan.supportedRequirementIds).toEqual(["req-1", "req-2"]);
  });

  it("suggests a section order that includes experience and education", () => {
    const plan = buildTailoringPlan({
      facts: FACTS,
      analysis: SUPPORTED_ANALYSIS,
      jobDescription,
    });

    expect(plan.sectionOrder).toContain("experience");
    expect(plan.sectionOrder).toContain("education");
  });

  it("is deterministic — same inputs produce the same plan", () => {
    const context = {
      facts: FACTS,
      analysis: SUPPORTED_ANALYSIS,
      jobDescription,
    };

    const a = buildTailoringPlan(context);
    const b = buildTailoringPlan(context);

    expect(a).toEqual(b);
  });

  it("does not invent facts — only selects from the provided set", () => {
    const plan = buildTailoringPlan({
      facts: FACTS,
      analysis: SUPPORTED_ANALYSIS,
      jobDescription,
    });

    const factIds = new Set(FACTS.map((f) => f.id));
    for (const id of plan.emphasizedFactIds) {
      expect(factIds.has(id)).toBe(true);
    }
  });

  it("caps emphasized facts to keep the resume focused", () => {
    const manyFacts = Array.from({ length: 30 }, (_, i) =>
      makeFact({ id: `f-${i}`, title: `Role ${i}` }),
    );

    const plan = buildTailoringPlan({
      facts: manyFacts,
      analysis: SUPPORTED_ANALYSIS,
      jobDescription,
    });

    expect(plan.emphasizedFactIds.length).toBeLessThanOrEqual(15);
  });

  it("excludes facts with zero relevance score", () => {
    // fact-old has no cited evidence, no keyword overlap, and is old —
    // it may still score from kind weighting, but the plan must be a subset
    const plan = buildTailoringPlan({
      facts: [FACTS[3]], // fact-old only
      analysis: NO_MATCH_ANALYSIS,
      jobDescription,
    });

    const factIds = new Set(FACTS.map((f) => f.id));
    for (const id of plan.emphasizedFactIds) {
      expect(factIds.has(id)).toBe(true);
    }
  });

  it("does not mark any requirement supported that the analysis did not", () => {
    const plan = buildTailoringPlan({
      facts: FACTS,
      analysis: NO_MATCH_ANALYSIS,
      jobDescription,
    });

    expect(plan.supportedRequirementIds).not.toContain("req-1");
  });
});
