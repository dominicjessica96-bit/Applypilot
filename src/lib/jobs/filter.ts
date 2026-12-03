import type { Job } from "@/lib/db/schema";

import { isOpenToNigeria, normalizeKeyPart } from "./normalize";
import type { FeedFilters, JobPreferencesLike, JobWithSource } from "./types";

const STOP_WORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "from",
  "into",
  "that",
  "this",
  "your",
  "you",
  "our",
  "are",
  "was",
  "were",
  "will",
  "can",
  "all",
  "any",
  "job",
  "role",
]);

function words(value: string): string[] {
  return normalizeKeyPart(value)
    .split(" ")
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function containsPhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return ` ${normalizeKeyPart(haystack)} `.includes(` ${needle} `);
}

/** A preference like "Product Designer" matches "Senior Product Designer". */
function titleMatches(title: string, preference: string): boolean {
  const normalizedTitle = normalizeKeyPart(title);
  const normalizedPreference = normalizeKeyPart(preference);

  if (!normalizedPreference) return false;
  if (containsPhrase(title, normalizedPreference)) return true;

  const tokens = words(preference);

  if (tokens.length === 0) return false;

  return tokens.every((token) => normalizedTitle.includes(token));
}

function locationMatches(
  job: Pick<Job, "location" | "workMode">,
  preference: string,
): boolean {
  const normalizedPreference = normalizeKeyPart(preference);

  if (!normalizedPreference) return false;

  if (normalizedPreference === "remote" && job.workMode === "remote") {
    return true;
  }

  if (!job.location) return false;

  if (containsPhrase(job.location, normalizedPreference)) return true;

  // "Worldwide" or "EMEA" roles are open to someone asking for Nigeria/Africa.
  const broad =
    normalizedPreference === "nigeria" ||
    normalizedPreference === "africa" ||
    normalizedPreference === "remote";

  return (
    broad && /worldwide|anywhere|global|africa|nigeria|emea/i.test(job.location)
  );
}

function companyIsExcluded(company: string, excluded: string[]): boolean {
  const normalizedCompany = normalizeKeyPart(company);

  return excluded.some((name) => {
    const normalizedName = normalizeKeyPart(name);
    return (
      normalizedName.length > 0 && normalizedCompany.includes(normalizedName)
    );
  });
}

function matchesPreferences(
  job: JobWithSource,
  preferences: JobPreferencesLike,
): boolean {
  if (companyIsExcluded(job.company, preferences.excludedCompanies)) {
    return false;
  }

  if (preferences.workModes.length > 0 && job.workMode) {
    if (!preferences.workModes.includes(job.workMode)) return false;
  }

  if (preferences.titles.length > 0) {
    const titleOk = preferences.titles.some((title) =>
      titleMatches(job.title, title),
    );

    if (!titleOk) return false;
  }

  if (preferences.locations.length > 0) {
    const locationOk = preferences.locations.some((location) =>
      locationMatches(job, location),
    );

    if (!locationOk) return false;
  }

  return true;
}

function matchesSearch(job: JobWithSource, query: string): boolean {
  const normalizedQuery = normalizeKeyPart(query);

  if (!normalizedQuery) return true;

  const haystack = normalizeKeyPart(
    [job.title, job.company, job.location, job.descriptionText]
      .filter(Boolean)
      .join(" "),
  );

  return haystack.includes(normalizedQuery);
}

function matchesMode(job: JobWithSource, mode: FeedFilters["mode"]): boolean {
  if (mode === "all") return true;

  return job.workMode === mode;
}

function matchesLocationFilter(job: JobWithSource, location: string): boolean {
  const normalizedFilter = normalizeKeyPart(location);

  if (!normalizedFilter) return true;

  if (!job.location) return false;

  if (containsPhrase(job.location, normalizedFilter)) return true;

  const broad =
    normalizedFilter === "nigeria" ||
    normalizedFilter === "africa" ||
    normalizedFilter === "remote";

  return (
    broad && /worldwide|anywhere|global|africa|nigeria|emea/i.test(job.location)
  );
}

export type JobSort = "relevance" | "input";

export type FilterOptions = {
  preferences?: JobPreferencesLike | null;
  filters: Pick<FeedFilters, "q" | "mode" | "location" | "ignorePreferences">;
  now?: Date;
  /**
   * "relevance" puts roles open to Nigeria first, then the newest. "input"
   * keeps the order already established by the query (used for saved jobs).
   */
  sort?: JobSort;
};

/** 2 = open to Nigeria, 1 = location unknown, 0 = a named restriction. */
function nigeriaRelevance(job: JobWithSource): number {
  if (isOpenToNigeria(job.location)) return 2;
  if (!job.location) return 1;
  return 0;
}

/**
 * Applies preferences and the person's explicit filters. The caller handles
 * pagination so it can show accurate totals.
 */
export function filterJobs(
  jobs: JobWithSource[],
  { preferences, filters, now = new Date(), sort = "relevance" }: FilterOptions,
): JobWithSource[] {
  const usePreferences = Boolean(preferences) && !filters.ignorePreferences;

  return jobs
    .filter((job) => {
      if (job.status !== "active") return false;
      if (job.expiresAt && job.expiresAt.getTime() <= now.getTime()) {
        return false;
      }

      if (
        usePreferences &&
        preferences &&
        !matchesPreferences(job, preferences)
      ) {
        return false;
      }

      if (!matchesMode(job, filters.mode)) return false;
      if (!matchesLocationFilter(job, filters.location)) return false;
      if (!matchesSearch(job, filters.q)) return false;

      return true;
    })
    .sort((a, b) => {
      if (sort === "input") return 0;

      const aRelevance = nigeriaRelevance(a);
      const bRelevance = nigeriaRelevance(b);

      if (aRelevance !== bRelevance) return bRelevance - aRelevance;

      const aPosted = a.postedAt?.getTime() ?? 0;
      const bPosted = b.postedAt?.getTime() ?? 0;

      if (aPosted !== bPosted) return bPosted - aPosted;

      return b.fetchedAt.getTime() - a.fetchedAt.getTime();
    });
}

export type Pagination<T> = {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
};

export function paginate<T>(
  items: T[],
  page: number,
  pageSize: number,
): Pagination<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const start = (safePage - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    page: safePage,
    pageCount,
    total: items.length,
  };
}

export function activeFilterCount(
  filters: Pick<FeedFilters, "q" | "mode" | "location">,
): number {
  let count = 0;

  if (filters.q.trim()) count += 1;
  if (filters.mode !== "all") count += 1;
  if (filters.location.trim()) count += 1;

  return count;
}
