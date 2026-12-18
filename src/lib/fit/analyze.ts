import type { ProfileFact } from "@/lib/db/schema";

import {
  extractRequirements,
  factTokens,
  keywords,
  type ExtractedRequirement,
} from "./extract";
import {
  FORBIDDEN_FIT_NOTE_LANGUAGE,
  summarizeCriteria,
  type CriterionKind,
  type CriterionStatus,
  type FitAnalysisResult,
  type FitCriterion,
} from "./types";

/**
 * The subset of a profile fact that fit analysis reads. The service passes
 * only verified facts; this module never fetches data on its own.
 */
export type FitAnalyzerFact = Pick<
  ProfileFact,
  | "id"
  | "kind"
  | "title"
  | "organization"
  | "startDate"
  | "endDate"
  | "isCurrent"
  | "location"
  | "description"
  | "bullets"
  | "skills"
  | "sourceQuote"
>;

export type FitAnalyzerContext = {
  facts: FitAnalyzerFact[];
  /** Basic profile location (not a verified fact, used only for gates). */
  profileLocation?: string | null;
  /** Saved job-preference locations (used only for gates). */
  preferredLocations?: string[] | null;
  /** Saved work-authorization preference (used only for gates). */
  authorization?: string | null;
  /** Fixed clock for deterministic year calculations in tests. */
  now?: Date;
};

const MAX_EVIDENCE = 4;

type IndexedFact = {
  fact: FitAnalyzerFact;
  index: number;
  tokens: Set<string>;
  tokensWithOrganization: Set<string>;
};

function searchableText(
  fact: FitAnalyzerFact,
  includeOrganization: boolean,
): string {
  return [
    fact.title,
    includeOrganization ? fact.organization : null,
    fact.description,
    ...(fact.bullets ?? []),
    ...(fact.skills ?? []),
    fact.sourceQuote,
  ]
    .filter(Boolean)
    .join(" ");
}

const KIND_WEIGHTS: Record<CriterionKind, Record<string, number>> = {
  skill: {
    skill: 5,
    experience: 4,
    project: 3,
    certification: 2,
    education: 1,
  },
  experience: {
    experience: 6,
    project: 4,
    skill: 2,
    certification: 1,
    education: 1,
  },
  education: { education: 6 },
  certification: { certification: 6 },
  language: {
    skill: 5,
    experience: 2,
    project: 2,
    certification: 2,
    education: 2,
  },
  authorization: {},
  location: {},
  other: {},
};

function weightFor(kind: CriterionKind, factKind: string): number {
  return KIND_WEIGHTS[kind][factKind] ?? 1;
}

type FactMatch = {
  fact: FitAnalyzerFact;
  index: number;
  matched: string[];
  weight: number;
};

type MatchResult = {
  matches: FactMatch[];
  covered: string[];
  missing: string[];
  all: boolean;
};

function matchFacts(
  indexed: IndexedFact[],
  required: string[],
  options: {
    kind: CriterionKind;
    kinds?: string[];
    includeOrganization?: boolean;
  },
): MatchResult {
  const pool = options.kinds
    ? indexed.filter((item) => options.kinds?.includes(item.fact.kind))
    : indexed;

  const matches: FactMatch[] = [];

  for (const item of pool) {
    const tokens = options.includeOrganization
      ? item.tokensWithOrganization
      : item.tokens;
    const matched = required.filter((keyword) => tokens.has(keyword));

    if (matched.length === 0) continue;

    matches.push({
      fact: item.fact,
      index: item.index,
      matched,
      weight: matched.length * 10 + weightFor(options.kind, item.fact.kind),
    });
  }

  matches.sort((a, b) => b.weight - a.weight || a.index - b.index);

  const covered = Array.from(new Set(matches.flatMap((item) => item.matched)));
  const missing = required.filter((keyword) => !covered.includes(keyword));

  return {
    matches,
    covered,
    missing,
    all: required.length > 0 && missing.length === 0,
  };
}

const KEYWORD_LABELS: Record<string, string> = {
  ai: "AI",
  api: "API",
  aws: "AWS",
  bachelor: "Bachelor's",
  cpp: "C++",
  csharp: "C#",
  css: "CSS",
  doctorate: "Doctorate",
  gcp: "Google Cloud",
  html: "HTML",
  js: "JavaScript",
  license: "License",
  master: "Master's",
  ml: "ML",
  node: "Node.js",
  powerbi: "Power BI",
  qa: "QA",
  react: "React",
  sql: "SQL",
  ts: "TypeScript",
  ui: "UI",
  ux: "UX",
};

function displayKeyword(token: string): string {
  const label =
    KEYWORD_LABELS[token] ?? token.charAt(0).toUpperCase() + token.slice(1);

  // Requirement sentences are untrusted source text. A note never repeats a
  // prediction or hiring-outcome word, even when the posting used one.
  if (FORBIDDEN_FIT_NOTE_LANGUAGE.test(label)) return "a related term";

  return label;
}

function missingLabel(missing: string[]): string {
  const shown = missing.slice(0, 3).map(displayKeyword);
  const extra = missing.length - shown.length;

  return extra > 0 ? `${shown.join(", ")} and ${extra} more` : shown.join(", ");
}

function uniqueFactIds(
  matches: FactMatch[],
  extraIds: string[] = [],
): string[] {
  const ids: string[] = [];

  for (const match of matches) {
    if (!ids.includes(match.fact.id)) ids.push(match.fact.id);
  }

  for (const id of extraIds) {
    if (!ids.includes(id)) ids.push(id);
  }

  return ids.slice(0, MAX_EVIDENCE);
}

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function parseMonth(
  value: string | null | undefined,
  edge: "start" | "end",
  now: Date,
): number | null {
  if (!value) return null;

  const text = value.trim().toLowerCase();

  if (!text) return null;

  if (/^(present|current|now|date|ongoing)$/i.test(text)) {
    return edge === "end"
      ? now.getUTCFullYear() * 12 + now.getUTCMonth()
      : null;
  }

  const yearMatch = text.match(/\b(?:19|20)\d{2}\b/);

  if (!yearMatch) return null;

  const year = Number(yearMatch[0]);
  const isoMonth = text.match(/^\s*\d{4}[-/](\d{1,2})\b/);
  let month: number | null = null;

  if (isoMonth) {
    const parsed = Number(isoMonth[1]);

    if (parsed >= 1 && parsed <= 12) month = parsed - 1;
  }

  if (month === null) {
    const monthMatch = text.match(
      /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/,
    );

    if (monthMatch) month = MONTHS[monthMatch[1]];
  }

  if (month === null) month = edge === "start" ? 0 : 11;

  return year * 12 + month;
}

type ExperienceSpan = {
  start: number;
  end: number;
  factId: string;
  index: number;
};

type ExperienceYears = {
  months: number;
  hasDated: boolean;
  evidenceIds: string[];
};

function calculateExperienceYears(
  facts: FitAnalyzerFact[],
  now: Date,
): ExperienceYears {
  const currentMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const spans: ExperienceSpan[] = [];

  facts.forEach((fact, index) => {
    if (fact.kind !== "experience") return;

    const start = parseMonth(fact.startDate, "start", now);

    if (start === null) return;

    const end = fact.isCurrent
      ? currentMonth
      : parseMonth(fact.endDate, "end", now);

    if (end === null || end < start) return;

    spans.push({ start, end, factId: fact.id, index });
  });

  if (spans.length === 0) {
    return { months: 0, hasDated: false, evidenceIds: [] };
  }

  const ordered = [...spans].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Array<[number, number]> = [];

  for (const span of ordered) {
    const last = merged[merged.length - 1];

    if (!last || span.start > last[1] + 1) {
      merged.push([span.start, span.end]);
    } else {
      last[1] = Math.max(last[1], span.end);
    }
  }

  const months = merged.reduce(
    (total, [start, end]) => total + (end - start + 1),
    0,
  );
  const evidenceIds = [...spans]
    .sort((a, b) => a.index - b.index)
    .map((span) => span.factId)
    .slice(0, MAX_EVIDENCE);

  return { months, hasDated: true, evidenceIds };
}

function formatYears(months: number): string {
  const years = Math.round((months / 12) * 10) / 10;

  return Number.isInteger(years) ? String(years) : years.toFixed(1);
}

function yearPhrase(months: number): string {
  const value = formatYears(months);
  return `${value} ${value === "1" ? "year" : "years"}`;
}

const NIGERIA_PLACE =
  /\b(nigeria|nigerian|lagos|abuja|port harcourt|ibadan|kano|enugu|kaduna|benin city)\b/i;

type PlaceGroup = {
  group: string;
  label: string;
  matches: (text: string) => boolean;
};

const PLACE_GROUPS: PlaceGroup[] = [
  {
    group: "us",
    label: "the United States",
    matches: (text) =>
      /\b(?:united states(?: of america)?|america|usa)\b/i.test(text) ||
      /\bU\.?S\.?(?:A\.?)?\b/.test(text),
  },
  {
    group: "uk",
    label: "the United Kingdom",
    matches: (text) =>
      /\b(?:united kingdom|uk|u\.?k\.?|britain|british|england|scotland|wales)\b/i.test(
        text,
      ),
  },
  {
    group: "canada",
    label: "Canada",
    matches: (text) => /\b(?:canada|canadian)\b/i.test(text),
  },
  {
    group: "europe",
    label: "Europe",
    matches: (text) => /\b(?:europe|european union|emea|eu only)\b/i.test(text),
  },
  {
    group: "india",
    label: "India",
    matches: (text) => /\b(?:india|indian)\b/i.test(text),
  },
  {
    group: "australia",
    label: "Australia",
    matches: (text) => /\b(?:australia|australian)\b/i.test(text),
  },
  {
    group: "germany",
    label: "Germany",
    matches: (text) => /\b(?:germany|german)\b/i.test(text),
  },
  {
    group: "south-africa",
    label: "South Africa",
    matches: (text) => /\bsouth africa\b/i.test(text),
  },
  {
    group: "kenya",
    label: "Kenya",
    matches: (text) => /\bkenya\b/i.test(text),
  },
  {
    group: "ghana",
    label: "Ghana",
    matches: (text) => /\bghana\b/i.test(text),
  },
];

function joinLabels(labels: string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} or ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}`;
}

function locationGate(
  text: string,
  context: FitAnalyzerContext,
): { status: CriterionStatus; note: string } {
  const stated = [
    context.profileLocation,
    ...(context.preferredLocations ?? []),
  ]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value))
    .join(", ");

  if (!stated) {
    return {
      status: "not-evidenced",
      note: "This role states a location requirement. Add your location to your profile and confirm it with the employer.",
    };
  }

  const requiredGroups = PLACE_GROUPS.filter((place) => place.matches(text));
  const statedGroups = PLACE_GROUPS.filter((place) => place.matches(stated));
  const statedInNigeria = NIGERIA_PLACE.test(stated);
  const requiresNigeria = NIGERIA_PLACE.test(text);

  if (requiredGroups.length > 0) {
    const compatible = requiredGroups.some((required) =>
      statedGroups.some((candidate) => candidate.group === required.group),
    );

    if (compatible) {
      return {
        status: "not-evidenced",
        note: "Your stated location appears to fit this location requirement. The employer makes the final call.",
      };
    }

    if (statedInNigeria || statedGroups.length > 0) {
      return {
        status: "not-eligible",
        note: `This role asks for a location in ${joinLabels(requiredGroups.map((place) => place.label))}. Your profile lists ${stated}, which does not match.`,
      };
    }

    return {
      status: "not-evidenced",
      note: `This role asks for a location in ${joinLabels(requiredGroups.map((place) => place.label))}. Confirm that your location fits before applying.`,
    };
  }

  if (requiresNigeria) {
    if (statedInNigeria) {
      return {
        status: "not-evidenced",
        note: "Your stated location appears to fit this location requirement. The employer makes the final call.",
      };
    }

    if (statedGroups.length > 0) {
      return {
        status: "not-eligible",
        note: `This role asks for a location in Nigeria. Your profile lists ${stated}, which does not match.`,
      };
    }

    return {
      status: "not-evidenced",
      note: `This role asks for a location in Nigeria. Your profile lists ${stated}. Confirm that it fits before applying.`,
    };
  }

  return {
    status: "not-evidenced",
    note: "This role states a location or time-zone expectation. Confirm that your location fits before applying.",
  };
}

const NO_SPONSORSHIP_PATTERNS = [
  /\b(?:no|not|unable|without|cannot|can't|does not|do not|won't|will not|unfortunately)\b[^.!?\n]{0,90}\bsponsor\w*/i,
  /\bsponsor\w*\b[^.!?\n]{0,40}\b(?:is\s+)?(?:not|un)\s*(?:available|offered|provided)\b/i,
  /\bno\s+(?:visa\s+)?sponsorship\b/i,
];

function saysNoSponsorship(text: string): boolean {
  return NO_SPONSORSHIP_PATTERNS.some((pattern) => pattern.test(text));
}

function authorizationGate(
  text: string,
  context: FitAnalyzerContext,
): { status: CriterionStatus; note: string } {
  const authorization = context.authorization;
  const noSponsorship = saysNoSponsorship(text);

  if (noSponsorship) {
    if (authorization === "needs_sponsorship") {
      return {
        status: "not-eligible",
        note: "This posting does not offer visa sponsorship, and your work-authorization preference says you need it.",
      };
    }

    if (authorization) {
      return {
        status: "not-evidenced",
        note: "This posting does not offer visa sponsorship. Your preference says you do not need it, but confirm your work authorization with the employer.",
      };
    }

    return {
      status: "not-evidenced",
      note: "This posting does not offer visa sponsorship. Set your work authorization in preferences and confirm it fits.",
    };
  }

  if (authorization === "needs_sponsorship") {
    return {
      status: "not-evidenced",
      note: "Your work-authorization preference says you need sponsorship. Confirm that this employer offers it before applying.",
    };
  }

  if (authorization) {
    return {
      status: "not-evidenced",
      note: "Your work-authorization preference is recorded, but authorization is not part of your verified facts. Confirm it meets this requirement.",
    };
  }

  return {
    status: "not-evidenced",
    note: "This posting states a work-authorization requirement. Set your work authorization in preferences and confirm it with the employer.",
  };
}

function skillCriterion(
  requirement: ExtractedRequirement,
  required: string[],
  indexed: IndexedFact[],
): FitCriterion {
  const base = {
    id: requirement.id,
    requirement: requirement.text,
    kind: requirement.kind,
  };

  if (required.length === 0) {
    return {
      ...base,
      status: "not-evidenced",
      evidenceFactIds: [],
      note: "This requirement is too general to check against your verified facts.",
    };
  }

  const result = matchFacts(indexed, required, { kind: requirement.kind });

  if (result.all) {
    return {
      ...base,
      status: "supported",
      evidenceFactIds: uniqueFactIds(result.matches),
      note: "Your verified facts cover all terms in this requirement.",
    };
  }

  if (result.covered.length > 0) {
    return {
      ...base,
      status: "partial",
      evidenceFactIds: uniqueFactIds(result.matches),
      note: `Your verified facts cover some of this requirement. Missing: ${missingLabel(result.missing)}.`,
    };
  }

  return {
    ...base,
    status: "not-evidenced",
    evidenceFactIds: [],
    note: `No verified fact mentions ${missingLabel(result.missing)}.`,
  };
}

function credentialCriterion(
  requirement: ExtractedRequirement,
  required: string[],
  indexed: IndexedFact[],
  kind: "education" | "certification",
  emptyLabel: string,
): FitCriterion {
  const base = {
    id: requirement.id,
    requirement: requirement.text,
    kind,
  };
  const pool = indexed.filter((item) => item.fact.kind === kind);

  if (pool.length === 0) {
    return {
      ...base,
      status: "not-evidenced",
      evidenceFactIds: [],
      note: emptyLabel,
    };
  }

  if (required.length === 0) {
    return {
      ...base,
      status: "supported",
      evidenceFactIds: [pool[0].fact.id],
      note: `Your verified profile includes ${kind === "education" ? "an education fact" : "a certification fact"}.`,
    };
  }

  const result = matchFacts(indexed, required, {
    kind,
    kinds: [kind],
    includeOrganization: true,
  });

  if (result.all) {
    return {
      ...base,
      status: "supported",
      evidenceFactIds: uniqueFactIds(result.matches),
      note: "Your verified facts cover this requirement.",
    };
  }

  if (result.covered.length > 0) {
    return {
      ...base,
      status: "partial",
      evidenceFactIds: uniqueFactIds(result.matches),
      note: `Your verified ${kind} facts cover some of this requirement. Missing: ${missingLabel(result.missing)}.`,
    };
  }

  return {
    ...base,
    status: "not-evidenced",
    evidenceFactIds: [],
    note: `No verified ${kind} fact mentions ${missingLabel(result.missing)}.`,
  };
}

function languageCriterion(
  requirement: ExtractedRequirement,
  required: string[],
  indexed: IndexedFact[],
): FitCriterion {
  const base = {
    id: requirement.id,
    requirement: requirement.text,
    kind: "language" as const,
  };

  if (required.length === 0) {
    return {
      ...base,
      status: "not-evidenced",
      evidenceFactIds: [],
      note: "This requirement is too general to check against your verified facts.",
    };
  }

  const result = matchFacts(indexed, required, { kind: "language" });

  if (result.all) {
    return {
      ...base,
      status: "supported",
      evidenceFactIds: uniqueFactIds(result.matches),
      note: "Your verified facts mention every language in this requirement.",
    };
  }

  if (result.covered.length > 0) {
    return {
      ...base,
      status: "partial",
      evidenceFactIds: uniqueFactIds(result.matches),
      note: `Your verified facts mention some languages in this requirement. Missing: ${missingLabel(result.missing)}.`,
    };
  }

  return {
    ...base,
    status: "not-evidenced",
    evidenceFactIds: [],
    note: `No verified fact mentions ${missingLabel(result.missing)}.`,
  };
}

function experienceCriterion(
  requirement: ExtractedRequirement,
  required: string[],
  indexed: IndexedFact[],
  facts: FitAnalyzerFact[],
  now: Date,
): FitCriterion {
  const base = {
    id: requirement.id,
    requirement: requirement.text,
    kind: "experience" as const,
  };
  const keywordResult = matchFacts(indexed, required, {
    kind: "experience",
  });
  const experienceMatches = keywordResult.matches.filter((match) =>
    ["experience", "project"].includes(match.fact.kind),
  );

  if (requirement.years !== null) {
    const requiredYears = requirement.years;
    const years = calculateExperienceYears(facts, now);
    const yearMet = years.months >= requiredYears * 12;
    const hasKeywords = required.length > 0;

    if (!hasKeywords) {
      if (yearMet) {
        return {
          ...base,
          status: "supported",
          evidenceFactIds: uniqueFactIds([], years.evidenceIds),
          note: `Your verified experience dates cover ${yearPhrase(years.months)}.`,
        };
      }

      return {
        ...base,
        status: "not-evidenced",
        evidenceFactIds: [],
        note: years.hasDated
          ? `Your verified experience dates cover ${yearPhrase(years.months)}, below the ${requiredYears} years asked.`
          : `Add dated experience to your verified profile to check the ${requiredYears}-year requirement.`,
      };
    }

    if (yearMet && keywordResult.all) {
      if (experienceMatches.length > 0) {
        return {
          ...base,
          status: "supported",
          evidenceFactIds: uniqueFactIds(experienceMatches, years.evidenceIds),
          note: `Your verified experience covers ${yearPhrase(years.months)} and mentions every term in this requirement.`,
        };
      }

      return {
        ...base,
        status: "partial",
        evidenceFactIds: uniqueFactIds(
          keywordResult.matches,
          years.evidenceIds,
        ),
        note: `Your profile shows ${yearPhrase(years.months)} of experience and mentions ${missingLabel(required)}, but no role or project describes using it.`,
      };
    }

    if (yearMet) {
      return {
        ...base,
        status: "partial",
        evidenceFactIds: uniqueFactIds(
          keywordResult.matches,
          years.evidenceIds,
        ),
        note: `Your verified experience covers ${yearPhrase(years.months)}, but some terms are missing: ${missingLabel(keywordResult.missing)}.`,
      };
    }

    if (keywordResult.covered.length > 0) {
      return {
        ...base,
        status: "partial",
        evidenceFactIds: uniqueFactIds(
          keywordResult.matches,
          years.evidenceIds,
        ),
        note: years.hasDated
          ? `Your profile mentions some terms, but your dated experience covers ${yearPhrase(years.months)}, below the ${requiredYears} years asked.`
          : `Your profile mentions some terms, but it has no dated roles to confirm ${requiredYears} years of experience.`,
      };
    }

    return {
      ...base,
      status: "not-evidenced",
      evidenceFactIds: [],
      note: years.hasDated
        ? `No verified fact mentions ${missingLabel(keywordResult.missing)}, and your dated experience covers ${yearPhrase(years.months)}, below the ${requiredYears} years asked.`
        : `No verified fact mentions ${missingLabel(keywordResult.missing)}, and your profile has no dated roles to confirm ${requiredYears} years of experience.`,
    };
  }

  if (required.length === 0) {
    return {
      ...base,
      status: "not-evidenced",
      evidenceFactIds: [],
      note: "This requirement is too general to check against your verified facts.",
    };
  }

  if (keywordResult.all) {
    if (experienceMatches.length > 0) {
      return {
        ...base,
        status: "supported",
        evidenceFactIds: uniqueFactIds(
          experienceMatches,
          uniqueFactIds(keywordResult.matches),
        ),
        note: "Your verified roles or projects describe this experience.",
      };
    }

    return {
      ...base,
      status: "partial",
      evidenceFactIds: uniqueFactIds(keywordResult.matches),
      note: "Your profile mentions this experience, but no role or project describes it.",
    };
  }

  if (keywordResult.covered.length > 0) {
    return {
      ...base,
      status: "partial",
      evidenceFactIds: uniqueFactIds(keywordResult.matches),
      note: `Your verified facts cover some of this requirement. Missing: ${missingLabel(keywordResult.missing)}.`,
    };
  }

  return {
    ...base,
    status: "not-evidenced",
    evidenceFactIds: [],
    note: `No verified fact mentions ${missingLabel(keywordResult.missing)}.`,
  };
}

function analyzeRequirement(
  requirement: ExtractedRequirement,
  facts: FitAnalyzerFact[],
  indexed: IndexedFact[],
  context: FitAnalyzerContext,
): FitCriterion {
  const required = keywords(requirement.text);
  const now = context.now ?? new Date();

  switch (requirement.kind) {
    case "authorization":
      return {
        id: requirement.id,
        requirement: requirement.text,
        kind: "authorization",
        evidenceFactIds: [],
        ...authorizationGate(requirement.text, context),
      };
    case "location":
      return {
        id: requirement.id,
        requirement: requirement.text,
        kind: "location",
        evidenceFactIds: [],
        ...locationGate(requirement.text, context),
      };
    case "education":
      return credentialCriterion(
        requirement,
        required,
        indexed,
        "education",
        "No education fact is in your verified profile.",
      );
    case "certification":
      return credentialCriterion(
        requirement,
        required,
        indexed,
        "certification",
        "No certification fact is in your verified profile.",
      );
    case "language":
      return languageCriterion(requirement, required, indexed);
    case "experience":
      return experienceCriterion(requirement, required, indexed, facts, now);
    case "skill":
    case "other":
    default:
      return skillCriterion(requirement, required, indexed);
  }
}

/**
 * Deterministic fit analysis over verified facts.
 *
 * Every criterion in the output has one of four statuses. Claims of support
 * or partial support always cite fact IDs from the supplied facts; eligibility
 * gates never cite facts and are never marked supported.
 */
export function analyzeFit(
  descriptionText: string | null | undefined,
  context: FitAnalyzerContext,
): FitAnalysisResult {
  const indexed: IndexedFact[] = context.facts.map((fact, index) => ({
    fact,
    index,
    tokens: new Set(factTokens(searchableText(fact, false))),
    tokensWithOrganization: new Set(factTokens(searchableText(fact, true))),
  }));

  const requirements = extractRequirements(descriptionText);
  const criteria = requirements.map((requirement) =>
    analyzeRequirement(requirement, context.facts, indexed, context),
  );

  return {
    criteria,
    summary: summarizeCriteria(criteria),
  };
}
