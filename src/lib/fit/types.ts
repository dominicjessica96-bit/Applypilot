/** The four honest outcomes of a requirement check. */
export type CriterionStatus =
  "supported" | "partial" | "not-evidenced" | "not-eligible";

export type FitStatus = CriterionStatus;

/** Block list of all criterion statuses. */
export const CRITERION_STATUSES = [
  "supported",
  "partial",
  "not-evidenced",
  "not-eligible",
] as const;

export const CRITERION_KINDS = [
  "skill",
  "experience",
  "education",
  "certification",
  "language",
  "authorization",
  "location",
  "other",
] as const;

export type CriterionKind = (typeof CRITERION_KINDS)[number];

export type FitCriterion = {
  /** Stable within one analysis, for example "req-1". */
  id: string;
  requirement: string;
  kind: CriterionKind;
  status: CriterionStatus;
  /**
   * Profile facts that support a "supported" or "partial" result. Eligibility
   * gates (location, authorization) are not claims about the candidate, so
   * they never carry fact citations.
   */
  evidenceFactIds: string[];
  /** A short, plain-language explanation. Never a probability or a score. */
  note: string | null;
};

export type FitSummary = {
  total: number;
  supported: number;
  partial: number;
  notEvidenced: number;
  notEligible: number;
};

export type FitAnalysisResult = {
  criteria: FitCriterion[];
  summary: FitSummary;
};

/** The full shape returned by getFitAnalysisForJob, including state. */
export type FitAnalysisView =
  | { state: "not-found" }
  | {
      state: "profile-not-ready";
      reason: "empty" | "draft";
    }
  | {
      state: "ready";
      analysis: FitAnalysisResult;
      verifiedAt: Date | null;
      cached: boolean;
    };

/** Bump this when extraction or matching rules change. */
export const FIT_ANALYZER_VERSION = "deterministic-v1";

/**
 * Prediction and hiring-outcome wording is never allowed in generated
 * rationale. Source job text can contain anything; notes cannot.
 */
export const FORBIDDEN_FIT_NOTE_LANGUAGE =
  /\b(?:probabilit\w*|guarantee[ds]?|odds|chance[sd]?|likelihood|likely|probably|hire[ds]?|hiring|score[sd]?|scoring|percent(?:age)?)\b/i;

export const CRITERION_KIND_LABELS: Record<CriterionKind, string> = {
  skill: "Skill",
  experience: "Experience",
  education: "Education",
  certification: "Certification",
  language: "Language",
  authorization: "Work authorization",
  location: "Location",
  other: "Other",
};

/** Blockers are always rendered before the other groups. */
export const CRITERION_GROUP_ORDER: CriterionStatus[] = [
  "not-eligible",
  "supported",
  "partial",
  "not-evidenced",
];

export const CRITERION_GROUP_LABELS: Record<CriterionStatus, string> = {
  supported: "Supported by your facts",
  partial: "Partly supported",
  "not-evidenced": "Not evidenced",
  "not-eligible": "Blockers",
};

export function groupCriteria(
  criteria: FitCriterion[],
): Array<{ status: CriterionStatus; criteria: FitCriterion[] }> {
  return CRITERION_GROUP_ORDER.map((status) => ({
    status,
    criteria: criteria.filter((criterion) => criterion.status === status),
  })).filter((group) => group.criteria.length > 0);
}

export function summarizeCriteria(criteria: FitCriterion[]): FitSummary {
  return {
    total: criteria.length,
    supported: criteria.filter((item) => item.status === "supported").length,
    partial: criteria.filter((item) => item.status === "partial").length,
    notEvidenced: criteria.filter((item) => item.status === "not-evidenced")
      .length,
    notEligible: criteria.filter((item) => item.status === "not-eligible")
      .length,
  };
}

/** Extract the overall FitStatus from an array of criteria. */
export function fitStatusFromCriteria(criteria: FitCriterion[]): FitStatus {
  if (criteria.length === 0) return "not-evidenced";
  const supported = criteria.filter((c) => c.status === "supported").length;
  const partial = criteria.filter((c) => c.status === "partial").length;
  const notEligible = criteria.filter(
    (c) => c.status === "not-eligible",
  ).length;
  const notEvidenced = criteria.filter(
    (c) => c.status === "not-evidenced",
  ).length;

  const total = supported + partial + notEligible;

  if (notEligible > 0) return "not-eligible";
  if (supported + partial === 0) return "not-evidenced";
  if (supported === total) return "supported";
  return "partial";
}
