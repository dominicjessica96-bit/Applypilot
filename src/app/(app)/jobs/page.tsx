import type { Metadata } from "next";
import Link from "next/link";
import {
  Bookmark,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
} from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { JobCard } from "@/components/domain/job-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getActiveCatalogJobs } from "@/lib/jobs/cached";
import { activeFilterCount, filterJobs, paginate } from "@/lib/jobs/filter";
import { mayBeClosed, summarize } from "@/lib/jobs/normalize";
import {
  JOBS_PAGE_SIZE,
  WORK_MODE_LABELS,
  isWorkMode,
  type FeedFilters,
} from "@/lib/jobs/types";
import { listPastedJobs, listSavedJobs } from "@/lib/repositories/jobs";
import { getPreferences } from "@/lib/repositories/preferences";
import { requireSession } from "@/lib/session";

import { JobFilters } from "./job-filters";
import { PasteJobForm } from "./paste-job-form";
import { SaveJobButton } from "./save-job-button";

// Reads the session, preferences, and filters on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Jobs",
  description:
    "Sourced roles with honest provenance, checked against your verified profile.",
};

type SearchParams = {
  q?: string;
  mode?: string;
  location?: string;
  page?: string;
  view?: string;
  all?: string;
};

function single(value: string | undefined, max = 80): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseFilters(params: SearchParams): FeedFilters {
  const mode = single(params.mode, 12);

  return {
    q: single(params.q, 80),
    mode: isWorkMode(mode) ? mode : "all",
    location: single(params.location, 80),
    view: params.view === "saved" ? "saved" : "all",
    page: Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1),
    ignorePreferences: params.all === "1",
  };
}

function feedHref(
  filters: FeedFilters,
  overrides: Partial<FeedFilters> = {},
): string {
  const merged = { ...filters, ...overrides };
  const query = new URLSearchParams();

  if (merged.view === "saved") query.set("view", "saved");
  if (merged.q.trim()) query.set("q", merged.q.trim());
  if (merged.mode !== "all") query.set("mode", merged.mode);
  if (merged.location.trim()) query.set("location", merged.location.trim());
  if (merged.ignorePreferences) query.set("all", "1");
  if (merged.page > 1) query.set("page", String(merged.page));

  const search = query.toString();
  return search ? `/jobs?${search}` : "/jobs";
}

function postedLabel(date: Date | null): string {
  if (!date) return "Newly listed";

  return new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" }).format(date);
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { user } = await requireSession();
  const filters = parseFilters(await searchParams);

  const [preferences, catalog, pasted, savedJobs] = await Promise.all([
    getPreferences(user.id),
    getActiveCatalogJobs(),
    listPastedJobs(user.id),
    listSavedJobs(user.id),
  ]);

  const savedIds = new Set(savedJobs.map((job) => job.id));
  const pool = filters.view === "saved" ? savedJobs : [...catalog, ...pasted];

  const matched = filterJobs(pool, {
    preferences,
    // Saved jobs are kept regardless of what the preferences say now, in the
    // order they were saved rather than a relevance order.
    filters:
      filters.view === "saved"
        ? { ...filters, ignorePreferences: true }
        : filters,
    sort: filters.view === "saved" ? "input" : "relevance",
  });

  const page = paginate(matched, filters.page, JOBS_PAGE_SIZE);
  const filterCount = activeFilterCount(filters);
  const hasPreferences = Boolean(
    preferences &&
    (preferences.titles.length > 0 ||
      preferences.locations.length > 0 ||
      preferences.workModes.length > 0 ||
      preferences.excludedCompanies.length > 0),
  );
  const showingAll = filters.ignorePreferences;
  const isSavedView = filters.view === "saved";

  return (
    <>
      <PageHeader
        eyebrow="Discover"
        title="Jobs"
        description="Every role links back to where it came from. Save the ones worth checking against your verified profile."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant={isSavedView ? "primary" : "secondary"}>
              <Link
                href={feedHref(filters, {
                  view: isSavedView ? "all" : "saved",
                  page: 1,
                })}
              >
                <Bookmark aria-hidden="true" />
                {isSavedView
                  ? "All jobs"
                  : `Saved jobs${savedJobs.length > 0 ? ` (${savedJobs.length})` : ""}`}
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/preferences">
                <SlidersHorizontal aria-hidden="true" />
                Edit preferences
              </Link>
            </Button>
          </div>
        }
      />

      {isSavedView ? (
        <Alert tone="info" title="Showing saved jobs" className="mb-6">
          Saved jobs stay here even after they close, so you do not lose track
          of something you already started.{" "}
          <Link
            href={feedHref(filters, { view: "all", page: 1 })}
            className="focus-visible:outline-focus rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Browse all jobs
          </Link>
          .
        </Alert>
      ) : !hasPreferences ? (
        <Alert
          tone="info"
          title="Add preferences to narrow this list"
          className="mb-6"
        >
          Empty preferences mean no filtering. Tell us the titles, locations,
          and work modes you want and this list will follow them.{" "}
          <Link
            href="/preferences"
            className="focus-visible:outline-focus rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Set preferences
          </Link>
          .
        </Alert>
      ) : showingAll ? (
        <Alert tone="info" title="Showing every active job" className="mb-6">
          Your saved preferences are being ignored for this view.{" "}
          <Link
            href={feedHref(filters, { ignorePreferences: false, page: 1 })}
            className="focus-visible:outline-focus rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Use my preferences
          </Link>
          .
        </Alert>
      ) : (
        <Alert tone="info" title="Matched to your preferences" className="mb-6">
          Titles, locations, work modes, and excluded companies are applied
          before the list reaches you.{" "}
          <Link
            href={feedHref(filters, { ignorePreferences: true, page: 1 })}
            className="focus-visible:outline-focus rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Show all jobs
          </Link>
          .
        </Alert>
      )}

      <JobFilters
        defaults={{
          q: filters.q,
          mode: filters.mode,
          location: filters.location,
          view: filters.view,
        }}
      />

      <div className="mt-4">
        <PasteJobForm />
      </div>

      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-ink-900 text-sm font-medium">
          {page.total} {page.total === 1 ? "job" : "jobs"}
          {isSavedView ? " saved" : ""}
          {filterCount > 0 ? " matching your filters" : ""}
        </p>
        <p className="text-muted text-sm">
          {isSavedView
            ? "Most recently saved first."
            : "Roles open to Nigeria first, then newest. Full descriptions stay private."}
        </p>
      </div>

      {page.items.length === 0 ? (
        <div className="mt-4">
          {isSavedView ? (
            <EmptyState
              icon={Bookmark}
              title="No saved jobs yet"
              description="Save a role while you browse and it will wait for you here."
              action={
                <Button asChild variant="secondary" size="sm">
                  <Link href={feedHref(filters, { view: "all", page: 1 })}>
                    Browse all jobs
                  </Link>
                </Button>
              }
            />
          ) : catalog.length === 0 && pasted.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="The catalog is being prepared"
              description="No roles have been imported yet. In the meantime, set your preferences so the first list is relevant."
              action={
                <Button asChild variant="secondary" size="sm">
                  <Link href="/preferences">Set preferences</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Briefcase}
              title="No jobs match these filters"
              description="Try a broader keyword or location. Your saved preferences can also hide roles that would otherwise match."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button asChild variant="secondary" size="sm">
                    <Link
                      href={feedHref(filters, {
                        q: "",
                        mode: "all",
                        location: "",
                        page: 1,
                      })}
                    >
                      Clear filters
                    </Link>
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <Link href="/preferences">Edit preferences</Link>
                  </Button>
                </div>
              }
            />
          )}
        </div>
      ) : (
        <ul className="mt-4 grid list-none gap-4">
          {page.items.map((job) => (
            <li key={job.id}>
              <JobCard
                title={job.title}
                company={job.company}
                location={job.location ?? "Location not stated"}
                workMode={
                  job.workMode && isWorkMode(job.workMode)
                    ? WORK_MODE_LABELS[job.workMode]
                    : undefined
                }
                employmentType={job.employmentType ?? undefined}
                posted={postedLabel(job.postedAt)}
                source={
                  job.createdByUserId
                    ? "Pasted by you"
                    : job.sourceName
                      ? `via ${job.sourceName}`
                      : "Curated list"
                }
                sourceHref={job.createdByUserId ? null : job.sourceUrl}
                summary={summarize(job.descriptionText, 240) || undefined}
                mayBeClosed={mayBeClosed(job)}
                viewHref={`/jobs/${job.id}`}
                checkFitHref={`/jobs/${job.id}/fit`}
                saveSlot={
                  <SaveJobButton jobId={job.id} saved={savedIds.has(job.id)} />
                }
              />
            </li>
          ))}
        </ul>
      )}

      {page.pageCount > 1 ? (
        <nav
          aria-label="Job pages"
          className="mt-6 flex flex-wrap items-center justify-between gap-3"
        >
          {page.page > 1 ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={feedHref(filters, { page: page.page - 1 })}>
                <ChevronLeft aria-hidden="true" />
                Previous
              </Link>
            </Button>
          ) : (
            <Button variant="secondary" size="sm" disabled>
              <ChevronLeft aria-hidden="true" />
              Previous
            </Button>
          )}

          <p className="text-muted text-sm">
            Page {page.page} of {page.pageCount}
          </p>

          {page.page < page.pageCount ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={feedHref(filters, { page: page.page + 1 })}>
                Next
                <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <Button variant="secondary" size="sm" disabled>
              Next
              <ChevronRight aria-hidden="true" />
            </Button>
          )}
        </nav>
      ) : null}
    </>
  );
}
