import "server-only";

import type { CvDraft, DraftContact, DraftFact } from "./types";

export type { CvDraft, DraftContact, DraftFact, FactKind } from "./types";

/**
 * Deterministic first pass over CV text.
 *
 * This is deliberately rule-based: it runs without an AI key, gives the same
 * output for the same file, and every fact it produces carries the line it came
 * from. The AI extractor (Phase 3 proper) replaces the heuristics behind the
 * same `DraftFact` shape, so the review UI does not change.
 */

type SectionKind =
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "other";

const HEADINGS: Array<{ kind: SectionKind; pattern: RegExp }> = [
  {
    kind: "summary",
    pattern: /^(PROFESSIONAL\s+)?(SUMMARY|PROFILE|OBJECTIVE|ABOUT( ME)?)$/,
  },
  {
    kind: "experience",
    pattern:
      /^(WORK|PROFESSIONAL|RELEVANT|EMPLOYMENT)?\s*(EXPERIENCE|HISTORY)$|^EMPLOYMENT$/,
  },
  {
    kind: "education",
    pattern: /^(EDUCATION|ACADEMIC BACKGROUND|QUALIFICATIONS)$/,
  },
  {
    kind: "skills",
    pattern: /^(SKILLS|CORE SKILLS|TECHNICAL SKILLS|COMPETENCIES)$/,
  },
  { kind: "projects", pattern: /^(PROJECTS|SELECTED PROJECTS|PORTFOLIO)$/ },
  {
    kind: "certifications",
    pattern: /^(CERTIFICATIONS?|LICENSES?|CERTIFICATES?|AWARDS)$/,
  },
];

const BULLET = /^\s*(?:[•▪◦·*\-–—]|\d+[.)])\s+/;
const MONTH =
  "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const DATE_RANGE = new RegExp(
  `((?:${MONTH}\\s+)?\\d{4})\\s*(?:[–—-]|to|until)\\s*((?:${MONTH}\\s+)?\\d{4}|present|current|now|date)`,
  "i",
);

function detectHeading(line: string): SectionKind | null {
  const cleaned = line.replace(/[\s:•\-–—]+$/u, "").trim();

  if (!cleaned || cleaned.length > 40) return null;

  const upper = cleaned.toUpperCase();

  for (const heading of HEADINGS) {
    if (heading.pattern.test(upper)) return heading.kind;
  }

  return null;
}

function splitSections(text: string): Map<SectionKind, string[]> {
  const sections = new Map<SectionKind, string[]>();
  let current: SectionKind = "other";

  for (const line of text.split("\n")) {
    const heading = detectHeading(line);

    if (heading) {
      current = heading;
      if (!sections.has(current)) sections.set(current, []);
      continue;
    }

    const bucket = sections.get(current) ?? [];
    bucket.push(line);
    sections.set(current, bucket);
  }

  return sections;
}

function nonEmpty(lines: string[]): string[] {
  return lines.map((line) => line.trim()).filter(Boolean);
}

function parseDates(header: string): {
  cleaned: string;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
} {
  const match = header.match(DATE_RANGE);

  if (!match) {
    return {
      cleaned: header,
      startDate: null,
      endDate: null,
      isCurrent: false,
    };
  }

  const end = match[2];
  const isCurrent = /present|current|now|date/i.test(end);

  return {
    cleaned: header
      .replace(match[0], " ")
      .replace(/\(\s*\)|\[\s*\]/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim(),
    startDate: match[1],
    endDate: isCurrent ? null : end,
    isCurrent,
  };
}

function parseHeader(header: string): {
  title: string;
  organization: string | null;
} {
  const withoutDates = parseDates(header)
    .cleaned.replace(/^[|,–—\s]+|[|,–—\s]+$/g, "")
    .trim();

  const separators = [/\s+[|—–]\s+/, /\s+at\s+/i, /\s*,\s*/];

  for (const separator of separators) {
    const parts = withoutDates
      .split(separator)
      .map((part) => part.replace(/^[|,–—\s]+|[|,–—\s]+$/g, "").trim())
      .filter(Boolean);

    if (parts.length >= 2) {
      return { title: parts[0], organization: parts.slice(1).join(", ") };
    }
  }

  return { title: withoutDates || "Untitled", organization: null };
}

function quoteFor(header: string, bullets: string[]): string {
  return [header, ...bullets].join("\n").slice(0, 600);
}

function buildEntries(
  lines: string[],
  kind: "experience" | "education" | "project",
): DraftFact[] {
  const facts: DraftFact[] = [];
  let header: string | null = null;
  let bullets: string[] = [];

  const flush = () => {
    if (!header) return;

    const dates = parseDates(header);
    const parsed = parseHeader(header);
    const confidence = Math.min(
      0.9,
      0.55 + (parsed.organization ? 0.2 : 0) + (dates.startDate ? 0.1 : 0),
    );

    facts.push({
      kind,
      title: parsed.title,
      organization: parsed.organization,
      startDate: dates.startDate,
      endDate: dates.endDate,
      isCurrent: dates.isCurrent,
      location: null,
      bullets,
      skills: [],
      sourceQuote: quoteFor(header, bullets),
      sourcePage: null,
      confidence,
    });

    header = null;
    bullets = [];
  };

  for (const raw of nonEmpty(lines)) {
    if (BULLET.test(raw)) {
      if (header) bullets.push(raw.replace(BULLET, "").trim());
      continue;
    }

    // A bare date range belongs to the entry above it.
    if (
      header &&
      DATE_RANGE.test(raw) &&
      raw.replace(DATE_RANGE, "").trim().length < 3
    ) {
      header = `${header} ${raw}`.trim();
      continue;
    }

    flush();
    header = raw;
  }

  flush();

  return facts.filter((fact) => fact.title.length > 1);
}

function buildSkills(lines: string[]): DraftFact[] {
  const block = nonEmpty(lines).join(", ");
  const skills = Array.from(
    new Set(
      block
        .split(/[,;|•·\n]/)
        .map((skill) => skill.replace(/^[-–—\s]+/, "").trim())
        .filter((skill) => skill.length > 1 && skill.length < 60),
    ),
  ).slice(0, 40);

  return skills.map((skill) => ({
    kind: "skill" as const,
    title: skill,
    organization: null,
    startDate: null,
    endDate: null,
    isCurrent: false,
    location: null,
    bullets: [],
    skills: [],
    sourceQuote: skill,
    sourcePage: null,
    confidence: 0.85,
  }));
}

function buildCertifications(lines: string[]): DraftFact[] {
  return nonEmpty(lines)
    .filter((line) => !BULLET.test(line))
    .map((line) => ({
      kind: "certification" as const,
      title: line.replace(/^[-–—\s]+/, "").trim(),
      organization: null,
      startDate: null,
      endDate: null,
      isCurrent: false,
      location: null,
      bullets: [],
      skills: [],
      sourceQuote: line,
      sourcePage: null,
      confidence: 0.7,
    }))
    .filter((fact) => fact.title.length > 1);
}

export function extractContact(text: string): DraftContact {
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0] ?? null;
  const phone =
    text.match(
      /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?){2,4}\d{2,4}/,
    )?.[0] ?? null;

  const links: Record<string, string> = {};
  const linkedin = text.match(
    /https?:\/\/(?:www\.)?linkedin\.com\/[^\s)]+/i,
  )?.[0];
  const github = text.match(/https?:\/\/(?:www\.)?github\.com\/[^\s)]+/i)?.[0];

  if (linkedin) links.linkedin = linkedin;
  if (github) links.github = github;

  return { email, phone: phone?.trim() ?? null, links };
}

export function parseCvDraft(text: string): CvDraft {
  const sections = splitSections(text);

  const facts: DraftFact[] = [
    ...buildEntries(sections.get("experience") ?? [], "experience"),
    ...buildEntries(sections.get("education") ?? [], "education"),
    ...buildEntries(sections.get("projects") ?? [], "project"),
    ...buildSkills(sections.get("skills") ?? []),
    ...buildCertifications(sections.get("certifications") ?? []),
  ];

  return { facts, contact: extractContact(text) };
}
