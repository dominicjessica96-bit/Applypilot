import { describe, expect, it } from "vitest";

import type { FitAnalysisResult, FitCriterion } from "@/lib/fit/types";
import {
  InvalidFitAnalysisError,
  assertValidFitAnalysis,
  validateFitAnalysis,
} from "@/lib/fit/validate";

const FACTS = [
  { id: "fact-skill", kind: "skill" },
  { id: "fact-edu", kind: "education" },
  { id: "fact-cert", kind: "certification" },
];

function criterion(overrides: Partial<FitCriterion> = {}): FitCriterion {
  return {
    id: "req-1",
    requirement: "Proficient in React.",
    kind: "skill",
    status: "supported",
    evidenceFactIds: ["fact-skill"],
    note: "Your verified facts cover all terms in this requirement.",
    ...overrides,
  };
}

function result(criteria: FitCriterion[]): FitAnalysisResult {
  return {
    criteria,
    summary: {
      total: criteria.length,
      supported: criteria.filter((item) => item.status === "supported").length,
      partial: criteria.filter((item) => item.status === "partial").length,
      notEvidenced: criteria.filter((item) => item.status === "not-evidenced")
        .length,
      notEligible: criteria.filter((item) => item.status === "not-eligible")
        .length,
    },
  };
}

function codes(value: FitAnalysisResult): string[] {
  return validateFitAnalysis(value, FACTS).map((issue) => issue.code);
}

describe("fit analysis validation", () => {
  it("accepts a grounded result with consistent counts", () => {
    expect(validateFitAnalysis(result([criterion()]), FACTS)).toEqual([]);
  });

  it("rejects malformed shapes", () => {
    const malformed = {
      criteria: "nope",
      summary: {},
    } as unknown as FitAnalysisResult;
    expect(
      validateFitAnalysis(malformed, FACTS).map((issue) => issue.code),
    ).toContain("invalid_shape");
  });

  it("requires evidence for supported and partial claims", () => {
    expect(codes(result([criterion({ evidenceFactIds: [] })]))).toContain(
      "missing_evidence",
    );
    expect(
      codes(
        result([
          criterion({
            status: "partial",
            evidenceFactIds: [],
            note: "Some terms are missing.",
          }),
        ]),
      ),
    ).toContain("missing_evidence");
  });

  it("rejects evidence on criteria that claim no support", () => {
    expect(codes(result([criterion({ status: "not-evidenced" })]))).toContain(
      "unexpected_evidence",
    );
  });

  it("rejects unknown, duplicate, and repeated evidence facts", () => {
    expect(
      codes(result([criterion({ evidenceFactIds: ["missing-fact"] })])),
    ).toContain("unknown_fact");
    expect(
      codes(
        result([criterion({ evidenceFactIds: ["fact-skill", "fact-skill"] })]),
      ),
    ).toContain("duplicate_evidence");
    expect(
      codes(
        result([
          criterion(),
          criterion({ id: "req-1", requirement: "Proficient in SQL." }),
        ]),
      ),
    ).toContain("duplicate_criterion");
  });

  it("never allows eligibility gates to be supported claims", () => {
    for (const kind of ["authorization", "location"] as const) {
      const supported = codes(
        result([
          criterion({
            kind,
            status: "supported",
            evidenceFactIds: ["fact-skill"],
            requirement: "Must be authorized to work in Nigeria.",
          }),
        ]),
      );
      expect(supported).toContain("eligibility_claim");
    }

    const partialGate = codes(
      result([
        criterion({
          kind: "location",
          status: "partial",
          evidenceFactIds: [],
          requirement: "Must be based in Lagos.",
        }),
      ]),
    );
    expect(partialGate).toContain("eligibility_claim");
  });

  it("only allows location and authorization gates to be blockers", () => {
    const skillBlocker = codes(
      result([
        criterion({
          kind: "skill",
          status: "not-eligible",
          evidenceFactIds: [],
          note: "This requirement is a blocker.",
        }),
      ]),
    );
    expect(skillBlocker).toContain("invalid_blocker");

    const gateBlocker = codes(
      result([
        criterion({
          kind: "authorization",
          status: "not-eligible",
          evidenceFactIds: [],
          note: "This posting does not offer visa sponsorship.",
          requirement: "Must be authorized to work without sponsorship.",
        }),
      ]),
    );
    expect(gateBlocker).toEqual([]);
  });

  it("requires credential claims to cite the matching fact kind", () => {
    expect(
      codes(
        result([
          criterion({
            kind: "education",
            evidenceFactIds: ["fact-skill"],
            requirement: "Bachelor's degree in Computer Science.",
          }),
        ]),
      ),
    ).toContain("evidence_kind_mismatch");

    expect(
      codes(
        result([
          criterion({
            kind: "certification",
            evidenceFactIds: ["fact-skill"],
            requirement: "PMP certification is required.",
          }),
        ]),
      ),
    ).toContain("evidence_kind_mismatch");

    expect(
      codes(
        result([
          criterion({
            kind: "education",
            evidenceFactIds: ["fact-edu"],
            requirement: "Bachelor's degree in Computer Science.",
          }),
        ]),
      ),
    ).toEqual([]);
  });

  it("rejects prediction and hiring-outcome wording in notes", () => {
    for (const note of [
      "You have a high probability of getting hired.",
      "Strong fit score of 8/10.",
      "There is a good chance this employer hires you.",
      "This guarantees an interview.",
      "Top 5 percent of applicants.",
    ]) {
      expect(codes(result([criterion({ note })]))).toContain(
        "forbidden_language",
      );
    }
  });

  it("does not inspect source requirement text for wording", () => {
    const value = result([
      criterion({
        requirement: "Must have a high probability of hiring and a top score.",
        kind: "skill",
        status: "not-evidenced",
        evidenceFactIds: [],
        note: "No verified fact mentions a related term.",
      }),
    ]);

    expect(validateFitAnalysis(value, FACTS)).toEqual([]);
  });

  it("rejects counts that do not match the criteria", () => {
    const value = result([criterion()]);
    value.summary.supported = 0;
    value.summary.notEvidenced = 1;

    expect(codes(value)).toContain("summary_mismatch");
  });

  it("throws InvalidFitAnalysisError when assertions fail", () => {
    const bad = result([criterion({ evidenceFactIds: [] })]);

    expect(() => assertValidFitAnalysis(bad, FACTS)).toThrow(
      InvalidFitAnalysisError,
    );
    expect(() =>
      assertValidFitAnalysis(result([criterion()]), FACTS),
    ).not.toThrow();
  });
});
