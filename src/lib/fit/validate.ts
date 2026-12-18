import { z } from "zod";

import {
  CRITERION_KINDS,
  CRITERION_STATUSES,
  FORBIDDEN_FIT_NOTE_LANGUAGE,
  summarizeCriteria,
  type FitAnalysisResult,
  type FitCriterion,
} from "./types";

export const fitCriterionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  requirement: z.string().trim().min(1).max(1000),
  kind: z.enum(CRITERION_KINDS),
  status: z.enum(CRITERION_STATUSES),
  evidenceFactIds: z.array(z.string().trim().min(1)).max(10),
  note: z.string().trim().max(600).nullable(),
});

export const fitSummarySchema = z.object({
  total: z.number().int().min(0),
  supported: z.number().int().min(0),
  partial: z.number().int().min(0),
  notEvidenced: z.number().int().min(0),
  notEligible: z.number().int().min(0),
});

export const fitAnalysisResultSchema = z.object({
  criteria: z.array(fitCriterionSchema),
  summary: fitSummarySchema,
});

export type FitValidationIssue = {
  code:
    | "invalid_shape"
    | "duplicate_criterion"
    | "duplicate_evidence"
    | "unknown_fact"
    | "missing_evidence"
    | "unexpected_evidence"
    | "eligibility_claim"
    | "invalid_blocker"
    | "evidence_kind_mismatch"
    | "forbidden_language"
    | "summary_mismatch";
  criterionId?: string;
  message: string;
};

export type FitValidationFact = {
  id: string;
  kind?: string;
};

function criterionIdFromPath(path: PropertyKey[]): string | undefined {
  if (path[0] === "criteria" && typeof path[1] === "number") {
    return `criteria[${path[1]}]`;
  }

  return undefined;
}

/**
 * Checks a fit result against the facts that were supplied to the analyzer.
 * Returns every issue found so callers can log or reject the whole result.
 */
export function validateFitAnalysis(
  result: FitAnalysisResult,
  facts: ReadonlyArray<FitValidationFact>,
): FitValidationIssue[] {
  const parsed = fitAnalysisResultSchema.safeParse(result);

  if (!parsed.success) {
    return parsed.error.issues.map((issue) => ({
      code: "invalid_shape",
      criterionId: criterionIdFromPath(issue.path),
      message: `${issue.path.join(".") || "result"}: ${issue.message}`,
    }));
  }

  const issues: FitValidationIssue[] = [];
  const factsById = new Map(facts.map((fact) => [fact.id, fact]));
  const seenCriterionIds = new Set<string>();
  const data = parsed.data as FitAnalysisResult;

  for (const criterion of data.criteria) {
    const id = criterion.id;

    if (seenCriterionIds.has(id)) {
      issues.push({
        code: "duplicate_criterion",
        criterionId: id,
        message: "Criterion ids must be unique within one analysis.",
      });
    }
    seenCriterionIds.add(id);

    const seenFactIds = new Set<string>();

    for (const factId of criterion.evidenceFactIds) {
      if (seenFactIds.has(factId)) {
        issues.push({
          code: "duplicate_evidence",
          criterionId: id,
          message: "A fact may appear only once in a criterion's evidence.",
        });
      }
      seenFactIds.add(factId);

      if (!factsById.has(factId)) {
        issues.push({
          code: "unknown_fact",
          criterionId: id,
          message:
            "Evidence cites a fact that was not supplied for this profile.",
        });
      }
    }

    const isGate =
      criterion.kind === "authorization" || criterion.kind === "location";
    const citesSupport =
      criterion.status === "supported" || criterion.status === "partial";

    if (isGate && citesSupport) {
      issues.push({
        code: "eligibility_claim",
        criterionId: id,
        message:
          "Eligibility gates cannot be marked supported or partially supported.",
      });
    }

    if (citesSupport && criterion.evidenceFactIds.length === 0) {
      issues.push({
        code: "missing_evidence",
        criterionId: id,
        message:
          "A supported or partially supported criterion must cite at least one fact.",
      });
    }

    if (!citesSupport && criterion.evidenceFactIds.length > 0) {
      issues.push({
        code: "unexpected_evidence",
        criterionId: id,
        message: "A criterion without support must not cite supporting facts.",
      });
    }

    if (criterion.status === "not-eligible" && !isGate) {
      issues.push({
        code: "invalid_blocker",
        criterionId: id,
        message:
          "Only authorization and location eligibility gates can be blockers.",
      });
    }

    if (citesSupport && criterion.kind === "education") {
      const hasEducationEvidence = criterion.evidenceFactIds.some(
        (factId) => factsById.get(factId)?.kind === "education",
      );

      if (!hasEducationEvidence) {
        issues.push({
          code: "evidence_kind_mismatch",
          criterionId: id,
          message: "An education claim needs an education fact as evidence.",
        });
      }
    }

    if (citesSupport && criterion.kind === "certification") {
      const hasCertificationEvidence = criterion.evidenceFactIds.some(
        (factId) => factsById.get(factId)?.kind === "certification",
      );

      if (!hasCertificationEvidence) {
        issues.push({
          code: "evidence_kind_mismatch",
          criterionId: id,
          message:
            "A certification claim needs a certification fact as evidence.",
        });
      }
    }

    if (criterion.note && FORBIDDEN_FIT_NOTE_LANGUAGE.test(criterion.note)) {
      issues.push({
        code: "forbidden_language",
        criterionId: id,
        message: "A note must not use prediction or hiring-outcome language.",
      });
    }
  }

  const expected = summarizeCriteria(data.criteria as FitCriterion[]);
  const summary = data.summary;

  if (
    expected.total !== summary.total ||
    expected.supported !== summary.supported ||
    expected.partial !== summary.partial ||
    expected.notEvidenced !== summary.notEvidenced ||
    expected.notEligible !== summary.notEligible
  ) {
    issues.push({
      code: "summary_mismatch",
      message: "Summary counts do not match the criteria list.",
    });
  }

  return issues;
}

export class InvalidFitAnalysisError extends Error {
  issues: FitValidationIssue[];

  constructor(issues: FitValidationIssue[]) {
    super("Fit analysis failed validation.");
    this.name = "InvalidFitAnalysisError";
    this.issues = issues;
  }
}

export function assertValidFitAnalysis(
  result: FitAnalysisResult,
  facts: ReadonlyArray<FitValidationFact>,
): void {
  const issues = validateFitAnalysis(result, facts);

  if (issues.length > 0) throw new InvalidFitAnalysisError(issues);
}
