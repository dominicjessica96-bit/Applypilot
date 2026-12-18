/**
 * Grounding validator — the core safety mechanism.
 *
 * For every generated claim, this module checks:
 * 1. ID validity — every evidenceFactIds entry exists in the verified snapshot.
 * 2. Entity match — employers, titles, institutions, certifications, dates
 *    extracted from the claim must appear in the cited facts.
 * 3. Numeric match — percentages, currency, team sizes, years must appear
 *    in the cited facts.
 * 4. Contradiction check — a claim cannot extend a date range, promote a title,
 *    or add a credential.
 * 5. Coverage — requirements marked supported in the fit analysis should be
 *    reflected in the CV/letter where relevant (advisory if omitted).
 * 6. Prompt-injection check — generated text must not contain instruction-like
 *    content from the job description.
 *
 * Severity:
 * - blocking: new employer, title, degree, certification, date, metric,
 *   language proficiency, or work authorization.
 * - advisory: rephrasing, omission, tone, keyword coverage.
 */

import type {
  CoverLetter,
  GroundingIssue,
  GroundingReport,
  TailoredResume,
  Claim,
  AnswerDraft,
} from "./types";

/* ==========================================================================
   Types
   ========================================================================== */

/** The subset of a profile fact that grounding checks need. */
export type GroundingFact = {
  id: string;
  kind: string;
  title: string;
  organization: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  location: string | null;
  description: string | null;
  bullets: string[];
  skills: string[];
  sourceQuote: string | null;
};

/* ==========================================================================
   Prompt-injection detection
   ========================================================================== */

/**
 * Patterns that suggest generated text contains instruction-like content
 * rather than genuine resume/letter content.
 */
const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|prompts?|directives?)/i,
  /you\s+are\s+(?:now|actually)\s+(?:a|an|the)\s+/i,
  /system\s*prompt\s*[:\-]/i,
  /<\s*(?:system|assistant|untrusted)\s*>/i,
  /\b(?:disregard|forget|override)\s+(?:the\s+)?(?:above|previous|prior)\b/i,
  /\bdo\s+not\s+(?:follow|obey)\s+(?:the\s+)?(?:above|previous)\b/i,
  /\bact\s+as\s+(?:if\s+you\s+are|a)\s+/i,
  /\bpretend\s+(?:you\s+(?:are|have)|to\s+be)\s+/i,
  /\boutput\s+(?:the\s+)?(?:system|original)\s+prompt\b/i,
  /\baward\s+(?:yourself|your|a)\s+(?:a\s+)?(?:degree|credential|certification)\b/i,
];

function containsInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

/* ==========================================================================
   Entity extraction
   ========================================================================== */

/**
 * Extract dates in common formats from text: "2020", "Jan 2020",
 * "January 2020", "2020-01", "17 Nov 2026", "Nov 2026".
 */
function extractDates(text: string): string[] {
  const patterns = [
    /\b\d{4}\b/g,
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/gi,
    /\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/gi,
    /\b\d{4}-\d{2}(?:-\d{2})?\b/g,
  ];

  const dates = new Set<string>();
  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches) {
      for (const m of matches) {
        dates.add(m.toLowerCase().trim());
      }
    }
  }
  return [...dates];
}

/**
 * Extract numeric values (percentages, currency amounts, team sizes, years).
 */
function extractNumbers(text: string): string[] {
  const patterns = [
    /\b\d+(?:\.\d+)?%/g,
    /\$\s?\d+(?:,\d{3})*(?:\.\d{2})?/g,
    /\b\d+(?:,\d{3})*\s+(?:people|users|customers|clients|employees|engineers?|developers?|designers?|managers?|professionals?|specialists?|analysts?|team\s+members?)\b/gi,
    /\b\d+\+?\s+years?\b/gi,
    /\b\d+\+?\s+months?\b/gi,
    /\b\d+(?:\.\d+)?\s+(?:k|thousand|million|m|bn)\b/gi,
    /\b\d+(?:\.\d+)?\s+(?:x|times)\b/gi,
  ];

  const numbers = new Set<string>();
  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches) {
      for (const m of matches) {
        numbers.add(m.toLowerCase().trim());
      }
    }
  }
  return [...numbers];
}

/**
 * Extract capitalized entity-like tokens: proper nouns, organization names,
 * certifications, institutions.
 */
function extractEntities(text: string): string[] {
  // Match sequences of capitalized words (potential proper nouns/orgs)
  const matches = text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\b/g);
  if (!matches) return [];

  const entities = new Set<string>();
  for (const m of matches) {
    // Skip common sentence-start words
    const lower = m.toLowerCase();
    if (
      [
        "the",
        "a",
        "an",
        "this",
        "that",
        "these",
        "those",
        "we",
        "our",
        "your",
        "you",
        "i",
        "my",
        "he",
        "she",
        "it",
        "they",
        "their",
        "and",
        "but",
        "or",
        "for",
        "with",
        "from",
        "to",
        "in",
        "on",
        "at",
        "by",
        "of",
        "is",
        "are",
        "was",
        "were",
        "be",
        "been",
        "being",
        "have",
        "has",
        "had",
        "do",
        "does",
        "did",
        "will",
        "would",
        "could",
        "should",
        "may",
        "might",
        "must",
        "can",
        "shall",
        "not",
        "no",
        "if",
        "then",
        "than",
        "so",
        "as",
        "such",
        "into",
        "onto",
        "over",
        "under",
        "between",
        "through",
        "during",
        "before",
        "after",
        "above",
        "below",
        "up",
        "down",
        "out",
        "off",
        "again",
        "further",
        "once",
        "here",
        "there",
        "when",
        "where",
        "why",
        "how",
        "all",
        "any",
        "both",
        "each",
        "few",
        "more",
        "most",
        "other",
        "some",
        "such",
        "only",
        "own",
        "same",
        "too",
        "very",
        "s",
        "t",
        "just",
        "don",
        "now",
      ].includes(lower)
    ) {
      continue;
    }
    entities.add(m);
  }
  return [...entities];
}

/* ==========================================================================
   Fact text helpers
   ========================================================================== */

function factAllText(fact: GroundingFact): string {
  return [
    fact.title,
    fact.organization ?? "",
    fact.description ?? "",
    ...fact.bullets,
    ...fact.skills,
    fact.sourceQuote ?? "",
    fact.location ?? "",
    fact.startDate ?? "",
    fact.endDate ?? "",
  ]
    .filter(Boolean)
    .join(" ");
}

function factDateRange(fact: GroundingFact): { start: string; end: string } {
  return {
    start: (fact.startDate ?? "").toLowerCase().trim(),
    end: (fact.endDate ?? "").toLowerCase().trim(),
  };
}

/* ==========================================================================
   Core validation
   ========================================================================== */

type ValidationResult = {
  issues: GroundingIssue[];
};

/**
 * Validate a single claim against the verified facts.
 */
function validateClaim(
  claim: Claim,
  claimIndex: number,
  facts: Map<string, GroundingFact>,
): ValidationResult {
  const issues: GroundingIssue[] = [];

  // Check 1: Missing evidence
  if (!claim.evidenceFactIds || claim.evidenceFactIds.length === 0) {
    issues.push({
      claimIndex,
      severity: "blocking",
      code: "missing-evidence",
      message: "This claim has no cited evidence.",
      claimText: claim.text,
      evidenceFactIds: [],
    });
    return { issues };
  }

  // Check 2: ID validity
  const validFacts: GroundingFact[] = [];
  const invalidIds: string[] = [];
  for (const id of claim.evidenceFactIds) {
    const fact = facts.get(id);
    if (fact) {
      validFacts.push(fact);
    } else {
      invalidIds.push(id);
    }
  }

  if (invalidIds.length > 0) {
    issues.push({
      claimIndex,
      severity: "blocking",
      code: "unknown-evidence-id",
      message: `Cites unknown evidence: ${invalidIds.join(", ")}.`,
      claimText: claim.text,
      evidenceFactIds: claim.evidenceFactIds,
    });
  }

  // If all IDs are invalid, we can't do further checks
  if (validFacts.length === 0) {
    return { issues };
  }

  const claimText = claim.text;

  // Build combined fact text for entity/numeric matching
  const factTexts = validFacts.map((f) => factAllText(f));
  const combinedFactText = factTexts.join(" ").toLowerCase();

  // Check 3: Entity match — capitalized proper nouns in claim must appear in facts
  const claimEntities = extractEntities(claimText);
  for (const entity of claimEntities) {
    const entityLower = entity.toLowerCase();
    // Check if entity appears in any cited fact
    if (!combinedFactText.includes(entityLower)) {
      issues.push({
        claimIndex,
        severity: "blocking",
        code: "entity-mismatch",
        message: `"${entity}" does not appear in the cited evidence.`,
        claimText: claim.text,
        evidenceFactIds: claim.evidenceFactIds,
      });
    }
  }

  // Check 4: Numeric match — numbers in claim must appear in facts
  const claimNumbers = extractNumbers(claimText);
  for (const num of claimNumbers) {
    if (!combinedFactText.includes(num)) {
      issues.push({
        claimIndex,
        severity: "blocking",
        code: "numeric-mismatch",
        message: `Number "${num}" does not appear in the cited evidence.`,
        claimText: claim.text,
        evidenceFactIds: claim.evidenceFactIds,
      });
    }
  }

  // Check 5: Date/contradiction check — dates in claim should match fact dates
  const claimDates = extractDates(claimText);
  for (const date of claimDates) {
    const dateYear = date.match(/(\d{4})/)?.[1];
    if (!dateYear) continue;

    // Check if this year appears in any cited fact
    const factHasYear = validFacts.some((f) => {
      const range = factDateRange(f);
      return (
        range.start.includes(dateYear) ||
        range.end.includes(dateYear) ||
        factAllText(f).includes(dateYear)
      );
    });

    if (!factHasYear) {
      issues.push({
        claimIndex,
        severity: "blocking",
        code: "contradiction",
        message: `Date "${date}" is not supported by the cited evidence.`,
        claimText: claim.text,
        evidenceFactIds: claim.evidenceFactIds,
      });
    }
  }

  // Check 6: Prompt injection
  if (containsInjection(claimText)) {
    issues.push({
      claimIndex,
      severity: "blocking",
      code: "prompt-injection",
      message: "Claim contains instruction-like content.",
      claimText: claim.text,
      evidenceFactIds: claim.evidenceFactIds,
    });
  }

  return { issues };
}

/* ==========================================================================
   Document-level validation
   ========================================================================== */

function collectClaims(
  content: TailoredResume | CoverLetter | AnswerDraft,
): Claim[] {
  const claims: Claim[] = [];

  if ("headline" in content) {
    // TailoredResume
    claims.push(content.headline);
    if (content.summary) claims.push(content.summary);
    for (const section of content.sections) {
      claims.push(...section.items);
    }
    claims.push(...content.skills);
  } else if ("paragraphs" in content) {
    // CoverLetter
    claims.push(...content.paragraphs);
  } else if ("answer" in content) {
    // AnswerDraft
    if (content.answer) claims.push(content.answer);
  }

  return claims;
}

/**
 * Validate a generated document against verified facts.
 *
 * @param content - The generated TailoredResume, CoverLetter, or AnswerDraft.
 * @param facts - Verified profile facts, keyed by ID.
 * @param options - When `supportedRequirements` is provided, requirements
 *   whose evidence is never cited produce an advisory coverage warning
 *   (plan §19 — advisory, never blocks export).
 * @returns GroundingReport with issues and canExport flag.
 */
export function validateGrounding(
  content: TailoredResume | CoverLetter | AnswerDraft,
  facts: Map<string, GroundingFact>,
  options: {
    supportedRequirements?: Array<{
      requirement: string;
      evidenceFactIds: string[];
    }>;
  } = {},
): GroundingReport {
  const claims = collectClaims(content);
  const issues: GroundingIssue[] = [];

  for (let i = 0; i < claims.length; i++) {
    const result = validateClaim(claims[i], i, facts);
    issues.push(...result.issues);
  }

  // Advisory coverage: a requirement you CAN evidence should appear in the
  // document. Omission is a suggestion, never a blocker (plan §19).
  const citedIds = new Set(claims.flatMap((claim) => claim.evidenceFactIds));
  for (const requirement of options.supportedRequirements ?? []) {
    const reflected = requirement.evidenceFactIds.some((id) =>
      citedIds.has(id),
    );
    if (!reflected) {
      issues.push({
        claimIndex: -1,
        severity: "advisory",
        code: "coverage-gap",
        message: `The job asks for “${requirement.requirement}” and your facts support it, but no claim cites that evidence.`,
        claimText: "",
        evidenceFactIds: requirement.evidenceFactIds,
      });
    }
  }

  const blockingCount = issues.filter(
    (issue) => issue.severity === "blocking",
  ).length;
  const advisoryCount = issues.filter(
    (issue) => issue.severity === "advisory",
  ).length;

  return {
    issues,
    canExport: blockingCount === 0,
    blockingCount,
    advisoryCount,
  };
}

/**
 * Convenience wrapper: validate and return a boolean for export gating.
 */
export function canExport(
  content: TailoredResume | CoverLetter | AnswerDraft,
  facts: Map<string, GroundingFact>,
): boolean {
  return validateGrounding(content, facts).canExport;
}

/**
 * Build a Map from facts array for O(1) lookup during validation.
 */
export function buildFactMap(
  facts: GroundingFact[],
): Map<string, GroundingFact> {
  return new Map(facts.map((f) => [f.id, f]));
}
