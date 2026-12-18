/**
 * Tailoring plan service — selects and orders verified facts for a job.
 *
 * The plan is deterministic: it reads the fit analysis (supported criteria
 * and their evidence fact IDs) and the job requirements, then produces an
 * ordered list of facts to emphasize, keywords to weave in, and section
 * ordering suggestions. No new content is invented — only existing verified
 * facts are selected and ordered.
 */

import type { FitAnalysisResult } from "@/lib/fit/types";
import type { TailoringPlan } from "./types";
import type { GroundingFact } from "./grounding";

/* ==========================================================================
   Types
   ========================================================================== */

export type TailoringContext = {
  /** The verified profile facts available for selection. */
  facts: GroundingFact[];
  /** The fit analysis result for this job + profile. */
  analysis: FitAnalysisResult;
  /** Raw job description text (for keyword extraction). */
  jobDescription: string;
};

/* ==========================================================================
   Keyword extraction
   ========================================================================== */

/**
 * Common stop words to exclude from keyword extraction.
 */
const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "in",
  "on",
  "at",
  "to",
  "for",
  "of",
  "with",
  "by",
  "from",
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
  "just",
  "now",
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
  "this",
  "that",
  "these",
  "those",
  "who",
  "whom",
  "which",
  "what",
  "while",
  "about",
  "against",
  "because",
  "until",
  "unless",
  "also",
  "etc",
  "eg",
  "ie",
  "via",
  "per",
  "etcetera",
]);

/**
 * Extract keywords from job description text.
 *
 * Returns top N unique keywords (excluding stop words), ordered by frequency
 * then alphabetically. Filters to words with length >= 3 to avoid noise.
 */
export function extractKeywords(
  text: string,
  maxKeywords: number = 20,
): string[] {
  const words = text
    .toLowerCase()
    // Sentence-final periods become spaces; internal dots (node.js) survive.
    .replace(/\.(?![a-z0-9])/g, " ")
    .replace(/[^a-z0-9\s+#.]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const frequency = new Map<string, number>();
  for (const word of words) {
    frequency.set(word, (frequency.get(word) ?? 0) + 1);
  }

  return [...frequency.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })
    .slice(0, maxKeywords)
    .map(([word]) => word);
}

/* ==========================================================================
   Fact selection and ordering
   ========================================================================== */

/**
 * Score a fact's relevance to the job based on:
 * - Whether it's cited as evidence for supported criteria (highest weight)
 * - Whether it matches job keywords
 * - Recency (more recent facts score higher)
 * - Whether it's a current position
 */
function scoreFact(
  fact: GroundingFact,
  supportedFactIds: Set<string>,
  keywords: Set<string>,
  now: Date,
): number {
  let score = 0;

  // Cited as evidence for a supported criterion — strongest signal
  if (supportedFactIds.has(fact.id)) {
    score += 100;
  }

  // Keyword overlap with job description
  const factText = [
    fact.title,
    fact.organization ?? "",
    fact.description ?? "",
    ...fact.bullets,
    ...fact.skills,
  ]
    .join(" ")
    .toLowerCase();

  for (const keyword of keywords) {
    if (factText.includes(keyword)) {
      score += 5;
    }
  }

  // Recency bonus — more recent facts are more relevant
  if (fact.isCurrent) {
    score += 20;
  } else if (fact.endDate) {
    const endYear = parseInt(fact.endDate.slice(0, 4), 10);
    const currentYear = now.getFullYear();
    if (!isNaN(endYear)) {
      const yearsAgo = currentYear - endYear;
      if (yearsAgo <= 1) score += 15;
      else if (yearsAgo <= 3) score += 10;
      else if (yearsAgo <= 5) score += 5;
    }
  }

  // Kind weighting — experience and skills are more relevant than education
  const kindWeights: Record<string, number> = {
    experience: 10,
    skill: 8,
    project: 7,
    certification: 6,
    education: 4,
    achievement: 5,
    language: 4,
    other: 2,
  };
  score += kindWeights[fact.kind] ?? 2;

  return score;
}

/**
 * Build a tailoring plan from the fit analysis and job context.
 *
 * The plan is deterministic — same inputs always produce the same plan.
 * It selects the most relevant verified facts, extracts job keywords,
 * and suggests section ordering.
 */
export function buildTailoringPlan(context: TailoringContext): TailoringPlan {
  const { facts, analysis, jobDescription } = context;

  // Collect fact IDs cited as evidence for supported criteria
  const supportedFactIds = new Set<string>();
  const supportedRequirementIds: string[] = [];

  for (const criterion of analysis.criteria) {
    if (criterion.status === "supported" || criterion.status === "partial") {
      supportedRequirementIds.push(criterion.id);
      for (const factId of criterion.evidenceFactIds) {
        supportedFactIds.add(factId);
      }
    }
  }

  // Extract keywords from job description
  const keywords = extractKeywords(jobDescription);

  // Score and rank facts
  const now = new Date();
  const keywordSet = new Set(keywords);

  const scoredFacts = facts
    .map((fact) => ({
      fact,
      score: scoreFact(fact, supportedFactIds, keywordSet, now),
    }))
    .filter((item) => item.score > 0) // Only include relevant facts
    .sort((a, b) => {
      // Primary: score descending
      if (b.score !== a.score) return b.score - a.score;
      // Secondary: cited facts first
      const aCited = supportedFactIds.has(a.fact.id) ? 1 : 0;
      const bCited = supportedFactIds.has(b.fact.id) ? 1 : 0;
      if (bCited !== aCited) return bCited - aCited;
      // Tertiary: alphabetical by title
      return a.fact.title.localeCompare(b.fact.title);
    });

  // Take top facts (cap at 15 to keep the resume focused)
  const emphasizedFactIds = scoredFacts
    .slice(0, 15)
    .map((item) => item.fact.id);

  // Suggest section ordering based on fact kinds
  const kindCounts = new Map<string, number>();
  for (const item of scoredFacts) {
    kindCounts.set(item.fact.kind, (kindCounts.get(item.fact.id) ?? 0) + 1);
  }

  // Standard section order, prioritized by presence of relevant facts
  const sectionPriority = [
    "experience",
    "skills",
    "projects",
    "education",
    "certifications",
    "achievements",
    "languages",
  ];

  const sectionOrder = sectionPriority.filter((section) => {
    // Include section if we have facts of that kind or it's always included
    const kind = section.replace(/s$/, ""); // plural → singular
    return (
      (kindCounts.get(kind) ?? 0) > 0 ||
      section === "experience" ||
      section === "education"
    );
  });

  return {
    emphasizedFactIds,
    keywords,
    sectionOrder,
    supportedRequirementIds,
  };
}
