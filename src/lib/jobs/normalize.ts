import { createHash } from "node:crypto";

import type { Job } from "@/lib/db/schema";

import type { WorkMode } from "./types";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  hellip: "…",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  rdquo: "”",
  rsquo: "’",
};

/**
 * Turns an employer's HTML description into plain text. Imported descriptions
 * are stored in the private database and never rendered as HTML.
 */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_match, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/&([a-z]+);/gi, (match, name: string) => {
      const entity = NAMED_ENTITIES[name.toLowerCase()];
      return entity ?? match;
    })
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Lowercases and drops punctuation so the same posting dedupes reliably. */
export function normalizeKeyPart(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function makeDedupeKey(input: {
  company: string;
  title: string;
  sourceUrl: string;
}): string {
  return sha256(
    [
      normalizeKeyPart(input.company),
      normalizeKeyPart(input.title),
      normalizeKeyPart(input.sourceUrl),
    ].join("|"),
  );
}

/**
 * A pasted job belongs to one person, so its dedupe key is namespaced by the
 * owner. Pasting the same posting twice updates the same private row.
 */
export function makePastedDedupeKey(
  userId: string,
  input: { company: string; title: string; sourceUrl: string },
): string {
  return sha256(`pasted|${userId}|${makeDedupeKey(input)}`);
}

export function contentHash(text: string | null | undefined): string {
  return sha256(text ?? "");
}

const EMPLOYMENT_TYPES: Array<[RegExp, string]> = [
  [/full[\s_-]?time/i, "Full-time"],
  [/part[\s_-]?time/i, "Part-time"],
  [/contract|contractor|freelance/i, "Contract"],
  [/intern(ship)?/i, "Internship"],
  [/temporary|temp\b/i, "Temporary"],
];

export function normalizeEmploymentType(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;

  for (const [pattern, label] of EMPLOYMENT_TYPES) {
    if (pattern.test(raw)) return label;
  }

  return raw.trim() || null;
}

export function deriveWorkMode(input: {
  remote?: boolean | null;
  location?: string | null;
  employmentType?: string | null;
  description?: string | null;
}): WorkMode | null {
  if (input.remote === true) return "remote";

  const location = input.location ?? "";

  if (/hybrid/i.test(location)) return "hybrid";
  if (/on[\s-]?site|in[\s-]?office/i.test(location)) return "onsite";
  if (/remote|anywhere|worldwide|work from home/i.test(location)) {
    return "remote";
  }

  if (/hybrid/i.test(input.employmentType ?? "")) return "hybrid";

  return null;
}

const SENIORITY_PATTERNS: Array<[RegExp, string]> = [
  [/\bintern(ship)?\b/i, "Internship"],
  [/\b(junior|jr\.?|graduate|entry[\s-]?level)\b/i, "Junior"],
  [/\b(principal|staff|lead|head|director|vp|chief|cto|ceo)\b/i, "Lead"],
  [/\b(senior|sr\.?)\b/i, "Senior"],
  [/\bmanager\b/i, "Manager"],
];

export function deriveSeniority(title: string): string | null {
  for (const [pattern, label] of SENIORITY_PATTERNS) {
    if (pattern.test(title)) return label;
  }

  return null;
}

/**
 * A short, plain-text preview. The full description stays in the database for
 * fit analysis; the UI only shows this summary and links to the original post.
 */
export function summarize(text: string | null | undefined, max = 320): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();

  if (clean.length <= max) return clean;

  const window = clean.slice(0, max);
  const sentenceEnd = Math.max(
    window.lastIndexOf(". "),
    window.lastIndexOf("! "),
    window.lastIndexOf("? "),
  );

  if (sentenceEnd >= max * 0.55) {
    return `${window.slice(0, sentenceEnd + 1)}`;
  }

  const wordEnd = window.lastIndexOf(" ");
  return `${window.slice(0, wordEnd > 0 ? wordEnd : max)}…`;
}

const OPEN_LOCATION =
  /worldwide|anywhere|global|africa|nigeria|emea|sub[\s-]?saharan/i;

/** True when a posting says it is open to people in Nigeria. */
export function isOpenToNigeria(location: string | null | undefined): boolean {
  if (!location) return false;

  return OPEN_LOCATION.test(location);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Labels a posting that is close to its expiry or has been listed for a long
 * time. We keep it visible and say so rather than hiding it silently.
 */
export function mayBeClosed(job: Job, now = new Date()): boolean {
  if (job.expiresAt) {
    const daysLeft = (job.expiresAt.getTime() - now.getTime()) / MS_PER_DAY;
    if (daysLeft <= 5) return true;
  }

  if (job.postedAt) {
    const daysListed = (now.getTime() - job.postedAt.getTime()) / MS_PER_DAY;
    if (daysListed >= 30) return true;
  }

  return false;
}

/** A pasted job is visible only to its owner. Catalog jobs are visible to all. */
export function isVisibleToUser(job: Job, userId: string): boolean {
  return job.createdByUserId === null || job.createdByUserId === userId;
}
