/**
 * Generation contracts for tailored CVs, cover letters, and screening answers.
 *
 * Every factual claim carries evidence IDs. The grounding validator (grounding.ts)
 * rejects claims that cite unknown facts, introduce new entities, or contradict
 * verified evidence. No claim may appear without at least one valid evidence ID.
 */

/* ==========================================================================
   Core claim type — every factual assertion in generated output
   ========================================================================== */

export const Claim = {
  /** The generated sentence or phrase. */
  text: "string",
  /** IDs of verified profile facts that support this claim. */
  evidenceFactIds: "string[]",
} as const;

export type Claim = {
  text: string;
  evidenceFactIds: string[];
};

/* ==========================================================================
   Tailored resume
   ========================================================================== */

export type ResumeSection = {
  heading: string;
  items: Claim[];
};

export type TailoredResume = {
  headline: Claim;
  summary?: Claim;
  sections: ResumeSection[];
  skills: Claim[];
};

/* ==========================================================================
   Cover letter
   ========================================================================== */

export type CoverLetter = {
  greeting: string;
  paragraphs: Claim[];
  closing: string;
};

/* ==========================================================================
   Screening answers (P1)
   ========================================================================== */

export type AnswerDraft = {
  question: string;
  answer: Claim | null;
  /** When true, the model had no evidence and the user must answer manually. */
  needsManual: boolean;
};

/* ==========================================================================
   Grounding report
   ========================================================================== */

export type GroundingIssueSeverity = "blocking" | "advisory";

export type GroundingIssue = {
  /** Index of the claim in the document (0-based), or -1 for document-level. */
  claimIndex: number;
  severity: GroundingIssueSeverity;
  code:
    | "unknown-evidence-id"
    | "entity-mismatch"
    | "numeric-mismatch"
    | "contradiction"
    | "prompt-injection"
    | "missing-evidence"
    | "coverage-gap";
  message: string;
  /** The claim text that triggered the issue. */
  claimText: string;
  /** Evidence IDs cited by the claim (may include invalid ones). */
  evidenceFactIds: string[];
};

export type GroundingReport = {
  issues: GroundingIssue[];
  /** True when no blocking issues exist — export is allowed. */
  canExport: boolean;
  /** Number of blocking issues. */
  blockingCount: number;
  /** Number of advisory issues. */
  advisoryCount: number;
};

/* ==========================================================================
   Artifact
   ========================================================================== */

export type ArtifactKind = "cv" | "cover_letter" | "answer";
export type ArtifactFormat = "docx" | "pdf" | "text" | "json";

export type Artifact = {
  id: string;
  applicationId: string;
  kind: ArtifactKind;
  format: ArtifactFormat;
  /** Canonical JSON content — the source of truth for rendering. */
  content: TailoredResume | CoverLetter | AnswerDraft;
  /** Grounding report computed at generation time, re-validated on save. */
  groundingReport: GroundingReport;
  /** Revision number — increments on each regeneration or edit. */
  revision: number;
  createdAt: Date;
};

/* ==========================================================================
   Tailoring plan
   ========================================================================== */

export type TailoringPlan = {
  /** Fact IDs to emphasize, in order of relevance. */
  emphasizedFactIds: string[];
  /** Keywords from the job description to weave into the resume. */
  keywords: string[];
  /** Section ordering suggestion for the tailored resume. */
  sectionOrder: string[];
  /** Fit criteria IDs that should be reflected in the CV. */
  supportedRequirementIds: string[];
};

/* ==========================================================================
   Generation result
   ========================================================================== */

export type GenerationResult<T> = {
  content: T;
  groundingReport: GroundingReport;
  /** True when a repair attempt was needed after initial validation failure. */
  repaired: boolean;
};
