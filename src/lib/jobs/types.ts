import type { Job, JobPreferences } from "@/lib/db/schema";

export type WorkMode = "remote" | "hybrid" | "onsite";

/** A job plus the provenance it was imported from. */
export type JobWithSource = Job & {
  sourceName: string | null;
  sourceTermsUrl: string | null;
};

/** A saved job joined to the application row that tracks it. */
export type SavedJob = JobWithSource & {
  applicationId: string;
  savedAt: Date;
};

export type FeedView = "all" | "saved";

export type FeedFilters = {
  q: string;
  mode: WorkMode | "all";
  location: string;
  view: FeedView;
  page: number;
  /** Set when the person asks to see everything, ignoring saved preferences. */
  ignorePreferences: boolean;
};

export type JobPreferencesLike = Pick<
  JobPreferences,
  "titles" | "locations" | "workModes" | "excludedCompanies"
>;

export const JOBS_PAGE_SIZE = 10;

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
};

export function isWorkMode(value: string): value is WorkMode {
  return value === "remote" || value === "hybrid" || value === "onsite";
}
