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
    expiresAt: null,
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

function fromHimalayas(raw: Json): SeedJob | null {
  const title = str(raw.title);
  const company = str(raw.companyName);
  const sourceUrl = str(raw.applicationLink) ?? str(raw.guid);

  if (!title || !company || !sourceUrl) return null;

  const restrictions = textList(raw.locationRestrictions);
  const location = restrictions.length > 0 ? restrictions.join(", ") : null;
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

/**
 * Fetches from four public job APIs, normalizes the results, and ranks roles
 * that are open to Nigeria first. The full descriptions go to the private
 * database; only a short summary is ever rendered.
 */
export async function collectSeedJobs(limit = 36): Promise<SeedCollection> {
  const errors: string[] = [];

  const sources: Array<{ name: string; load: () => Promise<unknown[]> }> = [
    {
      name: "Remotive",
      load: async () => {
        const data = (await fetchJson(
          "https://remotive.com/api/remote-jobs",
        )) as Json;
        return Array.isArray(data.jobs) ? (data.jobs as unknown[]) : [];
      },
    },
    {
      name: "Jobicy",
      load: async () => {
        const data = (await fetchJson(
          "https://jobicy.com/api/v2/remote-jobs?count=50",
        )) as Json;
        return Array.isArray(data.jobs) ? (data.jobs as unknown[]) : [];
      },
    },
    {
      name: "Working Nomads",
      load: async () => {
        const data = await fetchJson(
          "https://www.workingnomads.com/api/exposed_jobs/",
        );
        return Array.isArray(data) ? data : [];
      },
    },
    {
      name: "Himalayas",
      load: async () => {
        const data = (await fetchJson(
          "https://himalayas.app/jobs/api?limit=50",
        )) as Json;
        return Array.isArray(data.jobs) ? (data.jobs as unknown[]) : [];
      },
    },
  ];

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

    const mapper =
      name === "Remotive"
        ? fromRemotive
        : name === "Jobicy"
          ? fromJobicy
          : name === "Working Nomads"
            ? fromWorkingNomads
            : fromHimalayas;

    for (const item of result.value.items) {
      if (!item || typeof item !== "object") continue;

      const job = mapper(item as Json);

      if (job && isUseful(job)) collected.push(job);
    }
  });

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

  return { jobs: ranked.slice(0, limit), errors };
}
