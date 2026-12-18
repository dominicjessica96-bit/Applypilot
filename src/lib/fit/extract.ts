import { normalizeKeyPart } from "@/lib/jobs/normalize";

import type { CriterionKind } from "./types";

export type ExtractedRequirement = {
  /** "req-1", "req-2", ... in reading order. */
  id: string;
  text: string;
  kind: CriterionKind;
  /** A must/required/minimum demand, as opposed to a preference. */
  hard: boolean;
  /** Minimum years asked for, when the sentence states one. */
  years: number | null;
};

const MAX_REQUIREMENTS = 12;
const MIN_LENGTH = 18;
const MAX_LENGTH = 360;

const REQUIREMENT_HINT =
  /\b(require[sd]?|must|minimum|at least|proficien\w*|experience|years?|degree|bachelor'?s?|master'?s?|phd|doctorate|diploma|certif\w*|licen[sc]e|licensed|fluent|fluency|language|authori[sz]\w*|work permit|right to work|sponsor\w*|eligible|located|based in|reside\w*|knowledge|familiar\w*|ability|skills?)\b/i;

const FLUFF =
  /^(about (us|the (company|role|team|position))|we (offer|provide|believe|are|have|look forward)|benefits?|perks?|equal (employment )?opportunity|how to apply|apply (now|today|via)|salary|compensation|why join|join (us|our team)|who we are)\b/i;

const PREFERRED =
  /\b(preferred|nice to have|bonus|a plus|desirable|advantageous|ideally)\b/i;

const HARD =
  /\b(must|required?|requires|mandatory|essential|minimum|at least|only)\b/i;

const AUTHORIZATION =
  /\b(authori[sz]ed to work|work authori[sz]ation|right to work|work permit|visa|sponsorship|sponsor(ship)? (is )?(not )?(available|offered))\b/i;

const LOCATION =
  /\b(must be (based|located|residing)|located in|based in|reside[sd]? in|residing in|must live|within commuting distance|time ?zone)\b/i;

const EDUCATION =
  /\b(degree|bachelor'?s?|master'?s?|phd|doctorate|doctoral|bsc|msc|mba|beng|ba|diploma|university|tertiary)\b/i;

const CERTIFICATION =
  /\b(certif\w*|licen[sc]e|licensed|accredited|chartered|pmp|scrum master|itil|prince2?)\b/i;

const LANGUAGE =
  /\b(fluent|fluency|language|languages|english|french|spanish|portuguese|arabic|yoruba|igbo|hausa|swahili|german|mandarin)\b/i;

// "Experience" is checked last: a sentence about a degree or certificate is
// about that credential even if it mentions years of experience too.
const EXPERIENCE =
  /\b(experience (with|in)|proven experience|hands-on|background in)\b/i;

const STOP_WORDS = new Set([
  "about",
  "above",
  "across",
  "after",
  "again",
  "against",
  "all",
  "also",
  "and",
  "any",
  "are",
  "around",
  "because",
  "been",
  "before",
  "being",
  "between",
  "both",
  "but",
  "can",
  "could",
  "did",
  "does",
  "doing",
  "down",
  "during",
  "each",
  "few",
  "for",
  "from",
  "further",
  "had",
  "has",
  "have",
  "having",
  "her",
  "here",
  "hers",
  "herself",
  "him",
  "himself",
  "his",
  "how",
  "into",
  "its",
  "itself",
  "just",
  "more",
  "most",
  "must",
  "myself",
  "nor",
  "not",
  "now",
  "off",
  "once",
  "only",
  "other",
  "our",
  "ours",
  "ourselves",
  "out",
  "over",
  "own",
  "same",
  "she",
  "should",
  "some",
  "such",
  "than",
  "that",
  "the",
  "their",
  "theirs",
  "them",
  "themselves",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "too",
  "under",
  "until",
  "very",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "why",
  "with",
  "would",
  "you",
  "your",
  "yours",
  "yourself",
  "yourselves",
  // Requirement boilerplate. These words do not help match a fact.
  "ability",
  "able",
  "applicants",
  "application",
  "candidate",
  "candidates",
  "career",
  "company",
  "detail",
  "excellent",
  "experience",
  "experienced",
  "familiar",
  "familiarity",
  "good",
  "great",
  "highly",
  "ideal",
  "job",
  "knowledge",
  "least",
  "minimum",
  "motivated",
  "opportunity",
  "position",
  "positive",
  "preferred",
  "proficien",
  "proficiency",
  "proficient",
  "proven",
  "relevant",
  "require",
  "required",
  "requirement",
  "requirements",
  "requires",
  "role",
  "self",
  "skill",
  "skills",
  "strong",
  "successful",
  "understanding",
  "work",
  "working",
  "year",
  "years",
  "yrs",
  "including",
  "etc",
  "using",
  "use",
  "used",
  "within",
  "plus",
  "similar",
  "related",
  "field",
  "team",
  "teams",
  "join",
  "looking",
  "seeking",
  // Credential/language boilerplate. The topic word (degree, language name)
  // still carries the requirement; the label itself does not.
  "degree",
  "degrees",
  "equivalent",
  "accredited",
  "certification",
  "certifications",
  "certificate",
  "certificates",
  "fluent",
  "fluency",
  "language",
  "languages",
]);

const SHORT_TOKENS = new Set([
  "ai",
  "ba",
  "bi",
  "cd",
  "ci",
  "go",
  "js",
  "ml",
  "qa",
  "ts",
  "ui",
  "ux",
]);

const preprocess = (text: string): string =>
  text
    .replace(/\bc\+\+/gi, " cpp ")
    .replace(/\bc#/gi, " csharp ")
    .replace(/\bnode\.?js\b/gi, " node js ")
    .replace(/\bnext\.?js\b/gi, " next js ")
    .replace(/\breact\.?js\b/gi, " react js ")
    .replace(/\bamazon web services\b/gi, " aws ")
    .replace(/\bgoogle cloud platform\b/gi, " gcp ")
    .replace(/\bgoogle cloud\b/gi, " gcp ")
    .replace(/\bmicrosoft azure\b/gi, " azure ")
    .replace(/\bpower bi\b/gi, " powerbi ")
    .replace(/\bph\.?\s?d\.?\b/gi, " phd ")
    .replace(/\bb\.?\s?sc\.?\b/gi, " bsc ")
    .replace(/\bm\.?\s?sc\.?\b/gi, " msc ")
    .replace(/\bb\.?\s?eng\.?\b/gi, " beng ")
    .replace(/\bm\.?\s?ba\.?\b/gi, " mba ")
    .replace(/\bb\.?\s?a\.?\b/gi, " ba ");

/** Lowercase, punctuation-free text with the same aliases used by keywords. */
export function normalizeForMatch(text: string): string {
  return normalizeKeyPart(preprocess(text));
}

const CANONICAL: Record<string, string> = {
  javascript: "js",
  typescript: "ts",
  bachelors: "bachelor",
  bsc: "bachelor",
  beng: "bachelor",
  ba: "bachelor",
  masters: "master",
  msc: "master",
  mba: "master",
  phd: "doctorate",
  doctoral: "doctorate",
  licensed: "license",
  // Light role/verb normalization so "development" matches "developer" and
  // "engineer" matches "engineering" without a full stemmer.
  engineer: "engineer",
  engineers: "engineer",
  engineering: "engineer",
  develop: "develop",
  develops: "develop",
  developer: "develop",
  developers: "develop",
  development: "develop",
  developing: "develop",
  developed: "develop",
  design: "design",
  designs: "design",
  designer: "design",
  designers: "design",
  designing: "design",
  designed: "design",
  manage: "manage",
  manages: "manage",
  manager: "manage",
  managers: "manage",
  management: "manage",
  managing: "manage",
  managed: "manage",
  analyst: "analyst",
  analysts: "analyst",
  analysis: "analyst",
  analytics: "analyst",
  analyze: "analyst",
  analyzing: "analyst",
  analyzed: "analyst",
  market: "market",
  markets: "market",
  marketing: "market",
  marketer: "market",
  marketers: "market",
  sell: "sell",
  sells: "sell",
  selling: "sell",
  sales: "sell",
  communication: "communication",
  communications: "communication",
  communicate: "communication",
  communicating: "communication",
  communicated: "communication",
  lead: "lead",
  leads: "lead",
  leading: "lead",
  leader: "lead",
  leaders: "lead",
  leadership: "lead",
  led: "lead",
  write: "write",
  writes: "write",
  writing: "write",
  writer: "write",
  writers: "write",
  written: "write",
  test: "test",
  tests: "test",
  testing: "test",
  tester: "test",
  testers: "test",
  tested: "test",
  account: "account",
  accounts: "account",
  accounting: "account",
  accountant: "account",
  accountants: "account",
  teach: "teach",
  teaches: "teach",
  teaching: "teach",
  teacher: "teach",
  teachers: "teach",
  taught: "teach",
};

export function canonicalToken(token: string): string {
  const mapped = CANONICAL[token];

  if (mapped) return mapped;

  if (token.length > 4 && token.endsWith("ies")) {
    return `${token.slice(0, -3)}y`;
  }

  if (
    token.length > 4 &&
    token.endsWith("s") &&
    !token.endsWith("ss") &&
    !token.endsWith("us") &&
    !token.endsWith("is")
  ) {
    return token.slice(0, -1);
  }

  return token;
}

/**
 * Every token in a fact, canonicalized with the same aliases as keywords.
 * Fact text has no stop-word filtering so a required word late in a long
 * bullet list is still found.
 */
export function factTokens(text: string): string[] {
  return normalizeForMatch(text).split(" ").filter(Boolean).map(canonicalToken);
}

/**
 * Turns requirement text into comparable words. Aliases are folded so
 * "Bachelor's" can be evidenced by "BSc", and "JavaScript" by "JS".
 */
export function keywords(text: string): string[] {
  const raw = normalizeForMatch(text);
  const tokens = raw.split(" ").filter(Boolean);
  const result: string[] = [];

  for (const token of tokens) {
    if (token.length < 3 && !SHORT_TOKENS.has(token)) continue;
    if (STOP_WORDS.has(token)) continue;

    const canonical = canonicalToken(token);

    if (!result.includes(canonical)) result.push(canonical);
  }

  return result.slice(0, 10);
}

export function extractYears(text: string): number | null {
  const match = text.match(
    /\b(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\s*\+?\s*(?:years?|yrs?)\b/i,
  );

  if (!match) return null;

  const years = Number(match[1]);

  return Number.isFinite(years) && years > 0 && years <= 50 ? years : null;
}

function cleanChunk(chunk: string): string {
  return chunk
    .replace(/^\s*(?:[•●▪◦*\-–—]|\d{1,2}[.)])\s*/u, "")
    .replace(/\s+/g, " ")
    .replace(/^[:\-–—\s]+|[:\-–—\s]+$/g, "")
    .trim();
}

function splitChunks(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/<\s*(?:br|\/p|\/li|\/div|\/h[1-6])\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9"'(])/u)
    .map(cleanChunk)
    .filter((chunk) => chunk.length > 0);
}

function scoreChunk(text: string): number {
  let score = 0;

  if (HARD.test(text)) score += 5;
  if (extractYears(text) !== null) score += 5;
  if (AUTHORIZATION.test(text)) score += 5;
  if (EDUCATION.test(text)) score += 3;
  if (CERTIFICATION.test(text)) score += 3;
  if (LANGUAGE.test(text)) score += 2;
  if (LOCATION.test(text)) score += 2;
  if (EXPERIENCE.test(text)) score += 2;
  if (/\b(proficien\w*|knowledge|familiar\w*|ability|skills?)\b/i.test(text)) {
    score += 2;
  }

  return score;
}

function kindOf(text: string, years: number | null): CriterionKind {
  if (AUTHORIZATION.test(text)) return "authorization";
  if (LOCATION.test(text)) return "location";
  if (EDUCATION.test(text)) return "education";
  if (CERTIFICATION.test(text)) return "certification";
  if (LANGUAGE.test(text)) return "language";
  if (years !== null || EXPERIENCE.test(text)) return "experience";
  return "skill";
}

/**
 * Pulls requirement-like sentences from a posting. A description with no
 * requirement language yields an empty list; we never invent requirements.
 */
export function extractRequirements(
  descriptionText: string | null | undefined,
): ExtractedRequirement[] {
  if (!descriptionText) return [];

  const candidates = splitChunks(descriptionText)
    .filter((text) => text.length >= MIN_LENGTH && text.length <= MAX_LENGTH)
    .filter((text) => !FLUFF.test(text) || HARD.test(text))
    .filter((text) => REQUIREMENT_HINT.test(text))
    .map((text, index) => ({ text, index, score: scoreChunk(text) }))
    .filter((item) => item.score > 0);

  if (candidates.length === 0) return [];

  const seen = new Set<string>();
  const unique = candidates.filter((item) => {
    const key = normalizeKeyPart(item.text);

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const chosen = [...unique]
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, MAX_REQUIREMENTS)
    .sort((a, b) => a.index - b.index);

  return chosen.map((item, position) => {
    const years = extractYears(item.text);

    return {
      id: `req-${position + 1}`,
      text: item.text,
      kind: kindOf(item.text, years),
      hard:
        HARD.test(item.text) || (years !== null && !PREFERRED.test(item.text)),
      years,
    };
  });
}
