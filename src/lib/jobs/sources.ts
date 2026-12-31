import {
  deriveSeniority,
  deriveWorkMode,
  htmlToText,
  isOpenToNigeria,
  makeDedupeKey,
  normalizeEmploymentType,
} from "./normalize";
import type { ImportedJobInput } from "@/lib/repositories/jobs";

export type SeedJob = ImportedJobInput & { externalId: string };

type Json = Record<string, unknown>;

const USER_AGENT =
  "ApplyPilot pilot catalog (https://applypilot-plum-one.vercel.app)";

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function date(value: unknown): Date | null {
  if (typeof value === "number") {
    // Some APIs return Unix seconds, others milliseconds.
    const millis = value > 10_000_000_000 ? value : value * 1000;
    const parsed = new Date(millis);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}.`);
  }

  return response.json();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const REQUEST_GAP_MS = 120;
const JOBICY_PAGE_SIZE = 100;
const HIMALAYAS_PAGE_SIZE = 20;
const MAX_SEARCH_PAGES = 3;

function asJobArray(data: unknown): unknown[] {
  if (!data || typeof data !== "object") return [];
  const jobs = (data as Json).jobs;
  return Array.isArray(jobs) ? jobs : [];
}

/** Jobicy's unified endpoint paginates by cursor and returns up to 100 jobs. */
async function loadJobicyCatalog(limit: number): Promise<unknown[]> {
  const maxPages = Math.max(
    1,
    Math.min(10, Math.ceil(limit / JOBICY_PAGE_SIZE)),
  );
  const jobs: unknown[] = [];
  let cursor: string | null = null;

  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({ count: String(JOBICY_PAGE_SIZE) });
    if (cursor) params.set("cursor", cursor);

    const data = (await fetchJson(
      `https://jobicy.com/api/jobs?${params.toString()}`,
    )) as Json;
    const items = asJobArray(data);
    jobs.push(...items);

    const nextCursor = str(data.nextCursor);
    if (!nextCursor || nextCursor === cursor || data.hasMore === false) break;

    cursor = nextCursor;
    await sleep(REQUEST_GAP_MS);
  }

  return jobs;
}

/** Himalayas browse maxes out at 20 jobs per page; cursor pagination is preferred. */
async function loadHimalayasCatalog(limit: number): Promise<unknown[]> {
  const maxPages = Math.max(
    1,
    Math.min(10, Math.ceil(limit / HIMALAYAS_PAGE_SIZE)),
  );
  const jobs: unknown[] = [];
  let cursor: string | null = null;

  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({
      limit: String(HIMALAYAS_PAGE_SIZE),
    });
    if (cursor) params.set("cursor", cursor);

    const data = (await fetchJson(
      `https://himalayas.app/jobs/api?${params.toString()}`,
    )) as Json;
    const items = asJobArray(data);
    jobs.push(...items);

    const nextCursor = str(data.nextCursor);
    if (!nextCursor || nextCursor === cursor) break;

    cursor = nextCursor;
    await sleep(REQUEST_GAP_MS);
  }

  return jobs;
}

async function loadJobicyKeyword(keyword: string): Promise<unknown[]> {
  const jobs: unknown[] = [];
  let cursor: string | null = null;

  for (let page = 0; page < MAX_SEARCH_PAGES; page += 1) {
    const params = new URLSearchParams({
      count: String(JOBICY_PAGE_SIZE),
      tag: keyword,
      order: "match",
    });
    if (cursor) params.set("cursor", cursor);

    const data = (await fetchJson(
      `https://jobicy.com/api/jobs?${params.toString()}`,
    )) as Json;
    const items = asJobArray(data);
    jobs.push(...items);

    const nextCursor = str(data.nextCursor);
    if (!nextCursor || nextCursor === cursor || data.hasMore === false) break;

    cursor = nextCursor;
    await sleep(REQUEST_GAP_MS);
  }

  return jobs;
}

/**
 * Himalayas' country filter also includes worldwide-friendly roles, so
 * `country=NG` returns both Nigeria-only and globally open postings.
 */
async function loadHimalayasKeyword(keyword: string): Promise<unknown[]> {
  const jobs: unknown[] = [];

  for (let page = 1; page <= MAX_SEARCH_PAGES; page += 1) {
    const params = new URLSearchParams({
      q: keyword,
      country: "NG",
      sort: "recent",
      ai_training: "hide",
      page: String(page),
    });

    const data = (await fetchJson(
      `https://himalayas.app/jobs/api/search?${params.toString()}`,
    )) as Json;
    const items = asJobArray(data);
    jobs.push(...items);

    if (items.length === 0) break;
    await sleep(REQUEST_GAP_MS);
  }

  return jobs;
}

const LANGUAGE_SPECIFIC =
  /\b(german|deutsch|french|français|spanish|español|italian|japanese|korean|chinese|mandarin|dutch|portuguese|polish|russian)\b/i;

const STRICTLY_ELSEWHERE =
  /\b(us|usa|united states|canada|uk|united kingdom)\b\s*(only)?/i;

function isUseful(job: SeedJob): boolean {
  if (!job.title || !job.company || !job.sourceUrl) return false;
  if (LANGUAGE_SPECIFIC.test(job.title)) return false;
  return true;
}

function mostlyRestricted(location: string | null): boolean {
  if (!location) return false;
  if (isOpenToNigeria(location)) return false;
  return STRICTLY_ELSEWHERE.test(location);
}

function fromRemotive(raw: Json): SeedJob | null {
  const title = str(raw.title);
  const company = str(raw.company_name);
  const sourceUrl = str(raw.url);

  if (!title || !company || !sourceUrl) return null;

  const location = str(raw.candidate_required_location);
  const description = htmlToText(str(raw.description) ?? "");
  const postedAt = date(raw.publication_date);

  return {
    externalId: `remotive:${raw.id ?? sourceUrl}`,
    title,
    company,
    sourceUrl,
    location,
    workMode: "remote",
    employmentType: normalizeEmploymentType(str(raw.job_type)),
    seniority: deriveSeniority(title),
    descriptionText: description || null,
    sourceName: "Remotive",
    sourceTermsUrl: "https://remotive.com/terms",
    postedAt,
    expiresAt: null,
  };
}

function fromJobicy(raw: Json): SeedJob | null {
  const title = str(raw.jobTitle);
  const company = str(raw.companyName);
  const sourceUrl = str(raw.url);

  if (!title || !company || !sourceUrl) return null;

  const location = str(raw.jobGeo);
  const description = htmlToText(
    str(raw.jobDescription) ?? str(raw.jobExcerpt) ?? "",
  );
  const jobType = textList(raw.jobType).join(", ");

  return {
    externalId: `jobicy:${raw.id ?? sourceUrl}`,
    title,
    company,
    sourceUrl,
    location,
    workMode: "remote",
    employmentType: normalizeEmploymentType(jobType || null),
    seniority: str(raw.jobLevel) ?? deriveSeniority(title),
    descriptionText: description || null,
    sourceName: "Jobicy",
    sourceTermsUrl: "https://jobicy.com/terms",
    postedAt: date(raw.pubDate),
    expiresAt: date(raw.expiryDate),
  };
}

function fromWorkingNomads(raw: Json): SeedJob | null {
  const title = str(raw.title);
  const company = str(raw.company_name);
  const sourceUrl = str(raw.url);

  if (!title || !company || !sourceUrl) return null;

  const location = str(raw.location);
  const description = htmlToText(str(raw.description) ?? "");

  return {
    externalId: `workingnomads:${sourceUrl}`,
    title,
    company,
    sourceUrl,
    location,
    workMode: deriveWorkMode({ location, description }),
    employmentType: null,
    seniority: deriveSeniority(title),
    descriptionText: description || null,
    sourceName: "Working Nomads",
    sourceTermsUrl: "https://www.workingnomads.com/terms",
    postedAt: date(raw.pub_date),
    expiresAt: null,
  };
}

/**
 * Keeps Himalayas location labels readable: a role open to 148 countries is
 * described as "Nigeria + 147 other countries" instead of listing every
 * country. Empty restrictions mean the posting is worldwide.
 */
function formatHimalayasLocation(restrictions: string[]): string {
  if (restrictions.length === 0) return "Worldwide";
  if (restrictions.length === 1) return restrictions[0];

  if (restrictions.length <= 6) return restrictions.join(", ");

  const hasNigeria = restrictions.some(
    (country) => country.toLowerCase() === "nigeria",
  );

  return hasNigeria
    ? `Nigeria + ${restrictions.length - 1} other countries`
    : `${restrictions.length} countries`;
}

function fromHimalayas(raw: Json): SeedJob | null {
  const title = str(raw.title);
  const company = str(raw.companyName);
  const sourceUrl = str(raw.applicationLink) ?? str(raw.guid);

  if (!title || !company || !sourceUrl) return null;

  const restrictions = textList(raw.locationRestrictions);
  const location = formatHimalayasLocation(restrictions);
  const description = htmlToText(
    str(raw.description) ?? str(raw.excerpt) ?? "",
  );

  return {
    externalId: `himalayas:${sourceUrl}`,
    title,
    company,
    sourceUrl,
    location,
    workMode: "remote",
    employmentType: normalizeEmploymentType(str(raw.employmentType)),
    seniority: str(raw.seniority) ?? deriveSeniority(title),
    descriptionText: description || null,
    sourceName: "Himalayas",
    sourceTermsUrl: "https://himalayas.app/terms",
    postedAt: date(raw.pubDate),
    expiresAt: date(raw.expiryDate),
  };
}

export type SeedCollection = {
  jobs: SeedJob[];
  errors: string[];
};

type SourceSpec = {
  name: string;
  load: () => Promise<unknown[]>;
};

const MAPPERS: Record<string, (raw: Json) => SeedJob | null> = {
  Remotive: fromRemotive,
  Jobicy: fromJobicy,
  "Working Nomads": fromWorkingNomads,
  Himalayas: fromHimalayas,
};

async function loadRemotive(): Promise<unknown[]> {
  const data = (await fetchJson(
    "https://remotive.com/api/remote-jobs",
  )) as Json;
  return Array.isArray(data.jobs) ? (data.jobs as unknown[]) : [];
}

async function loadWorkingNomads(): Promise<unknown[]> {
  const data = await fetchJson(
    "https://www.workingnomads.com/api/exposed_jobs/",
  );
  return Array.isArray(data) ? data : [];
}

function dedupeAndRank(collected: SeedJob[], limit: number): SeedJob[] {
  const seen = new Set<string>();
  const unique: SeedJob[] = [];

  for (const job of collected) {
    const key = makeDedupeKey(job);

    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(job);
  }

  const ranked = unique.sort((a, b) => {
    const aOpen = isOpenToNigeria(a.location) ? 1 : 0;
    const bOpen = isOpenToNigeria(b.location) ? 1 : 0;

    if (aOpen !== bOpen) return bOpen - aOpen;

    const aRestricted = mostlyRestricted(a.location) ? 1 : 0;
    const bRestricted = mostlyRestricted(b.location) ? 1 : 0;

    if (aRestricted !== bRestricted) return aRestricted - bRestricted;

    return (b.postedAt?.getTime() ?? 0) - (a.postedAt?.getTime() ?? 0);
  });

  return ranked.slice(0, limit);
}

type CollectedSources = {
  collected: SeedJob[];
  errors: string[];
};

async function collectFromSources(
  sources: SourceSpec[],
): Promise<CollectedSources> {
  const errors: string[] = [];
  const results = await Promise.allSettled(
    sources.map(async (source) => ({
      name: source.name,
      items: await source.load(),
    })),
  );

  const collected: SeedJob[] = [];

  results.forEach((result, index) => {
    const name = sources[index].name;

    if (result.status === "rejected") {
      errors.push(
        `${name}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`,
      );
      return;
    }

    const mapper = MAPPERS[name];

    for (const item of result.value.items) {
      if (!item || typeof item !== "object") continue;

      const job = mapper(item as Json);

      if (job && isUseful(job)) collected.push(job);
    }
  });

  return { collected, errors };
}

/**
 * Fetches from four public job APIs, normalizes the results, and ranks roles
 * that are open to Nigeria first. The full descriptions go to the private
 * database; only a short summary is ever rendered.
 */
export async function collectSeedJobs(limit = 36): Promise<SeedCollection> {
  const sources: SourceSpec[] = [
    { name: "Remotive", load: loadRemotive },
    { name: "Jobicy", load: () => loadJobicyCatalog(limit) },
    { name: "Working Nomads", load: loadWorkingNomads },
    { name: "Himalayas", load: () => loadHimalayasCatalog(limit) },
  ];

  const { collected, errors } = await collectFromSources(sources);
  return { jobs: dedupeAndRank(collected, limit), errors };
}

/**
 * Keyword-aware search for curation exports. Jobicy is queried through its
 * unified API's `tag` filter; Himalayas uses its search API filtered to roles
 * open to Nigeria (which also includes worldwide roles). Remotive and Working
 * Nomads have no usable server-side keyword search, so their current snapshots
 * are scanned locally.
 */
/**
 * Pulls current roles from Himalayas' Nigeria-eligible search, newest first.
 * The API's `country=NG` filter includes both Nigeria-only and worldwide
 * postings, so every returned role is filtered again with `isOpenToNigeria`.
 */
export async function collectNigeriaOpenJobs(
  limit = 150,
): Promise<SeedCollection> {
  const maxPages = Math.min(
    50,
    Math.max(1, Math.ceil(limit / HIMALAYAS_PAGE_SIZE)),
  );
  const jobs: unknown[] = [];
  let error: string | null = null;

  for (let page = 1; page <= maxPages; page += 1) {
    try {
      const params = new URLSearchParams({
        country: "NG",
        sort: "recent",
        ai_training: "hide",
        page: String(page),
      });
      const data = (await fetchJson(
        `https://himalayas.app/jobs/api/search?${params.toString()}`,
      )) as Json;
      const items = asJobArray(data);

      if (items.length === 0) break;

      jobs.push(...items);
      await sleep(REQUEST_GAP_MS);
    } catch (reason) {
      error = `Himalayas: ${reason instanceof Error ? reason.message : String(reason)}`;
      break;
    }
  }

  const collected: SeedJob[] = [];

  for (const item of jobs) {
    if (!item || typeof item !== "object") continue;

    const job = fromHimalayas(item as Json);

    if (job && isUseful(job) && isOpenToNigeria(job.location)) {
      collected.push(job);
    }
  }

  return {
    jobs: dedupeAndRank(collected, limit),
    errors: error ? [error] : [],
  };
}

export async function searchPublicJobs(
  keywords: string[],
  limit = 500,
): Promise<SeedCollection> {
  const uniqueKeywords = Array.from(
    new Set(keywords.map((keyword) => keyword.trim()).filter(Boolean)),
  );

  if (uniqueKeywords.length === 0) {
    return { jobs: [], errors: [] };
  }

  const loadJobicyKeywords = async (): Promise<unknown[]> => {
    const jobs: unknown[] = [];

    for (const keyword of uniqueKeywords) {
      jobs.push(...(await loadJobicyKeyword(keyword)));
      await sleep(REQUEST_GAP_MS);
    }

    return jobs;
  };

  const loadHimalayasKeywords = async (): Promise<unknown[]> => {
    const jobs: unknown[] = [];

    for (const keyword of uniqueKeywords) {
      jobs.push(...(await loadHimalayasKeyword(keyword)));
      await sleep(REQUEST_GAP_MS);
    }

    return jobs;
  };

  const sources: SourceSpec[] = [
    { name: "Remotive", load: loadRemotive },
    { name: "Jobicy", load: loadJobicyKeywords },
    { name: "Working Nomads", load: loadWorkingNomads },
    { name: "Himalayas", load: loadHimalayasKeywords },
  ];

  const { collected, errors } = await collectFromSources(sources);
  return { jobs: dedupeAndRank(collected, limit), errors };
}
