import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Briefcase,
  CalendarDays,
  ExternalLink,
  MapPin,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { mayBeClosed, summarize } from "@/lib/jobs/normalize";
import { WORK_MODE_LABELS, isWorkMode } from "@/lib/jobs/types";
import { getJobForUser, getSavedJobIds } from "@/lib/repositories/jobs";
import { requireSession } from "@/lib/session";

import { SaveJobButton } from "../save-job-button";

// Reads the session and the job on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Job details",
  description:
    "A sourced role with its original link, dates, and a private summary.",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatDate(date: Date | null): string {
  if (!date) return "Not stated";

  return new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" }).format(date);
}

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { user } = await requireSession();
  const { jobId } = await params;

  if (!UUID.test(jobId)) notFound();

  const job = await getJobForUser(user.id, jobId);

  if (!job) notFound();

  const saved = (await getSavedJobIds(user.id)).has(job.id);
  const summary = summarize(job.descriptionText, 700);
  const closed = mayBeClosed(job);
  const isPasted = Boolean(job.createdByUserId);

  return (
    <>
      <div className="mb-5">
        <Button asChild variant="ghost" size="sm">
          <Link href="/jobs">
            <ArrowLeft aria-hidden="true" />
            Back to jobs
          </Link>
        </Button>
      </div>

      {closed ? (
        <Alert
          tone="warning"
          title="This posting may be closed"
          className="mb-6"
        >
          It has been listed for a while or is close to its expiry date. Open
          the original posting to confirm it is still open before you spend time
          on it.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="text-h2">{job.title}</CardTitle>
                  <CardDescription className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Briefcase className="size-4" aria-hidden="true" />
                      {job.company}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="size-4" aria-hidden="true" />
                      {job.location ?? "Location not stated"}
                    </span>
                  </CardDescription>
                </div>
                <SaveJobButton jobId={job.id} saved={saved} size="md" />
              </div>

              <div className="flex flex-wrap gap-2">
                {job.workMode && isWorkMode(job.workMode) ? (
                  <Badge variant="neutral">
                    {WORK_MODE_LABELS[job.workMode]}
                  </Badge>
                ) : null}
                {job.employmentType ? (
                  <Badge variant="outline">{job.employmentType}</Badge>
                ) : null}
                {job.seniority ? (
                  <Badge variant="outline">{job.seniority}</Badge>
                ) : null}
                <Badge variant="outline">Fit not checked</Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              <div>
                <h2 className="text-ink-900 text-sm font-semibold">
                  About this role
                </h2>
                <p className="text-ink-700 mt-2 text-sm leading-6 whitespace-pre-line">
                  {summary ||
                    "No description was provided for this role. Use the original link to read it."}
                </p>
                <p className="bg-paper-100 text-muted mt-3 rounded-sm p-3 text-xs leading-5">
                  This is a short preview. The full description is stored
                  privately and is only used to check your fit. Read the
                  original posting for everything the employer wrote.
                </p>
              </div>

              <div className="border-line flex flex-wrap gap-2 border-t pt-5">
                {job.sourceUrl ? (
                  <Button asChild variant="secondary">
                    <a href={job.sourceUrl} target="_blank" rel="noreferrer">
                      Open original posting
                      <ExternalLink aria-hidden="true" />
                    </a>
                  </Button>
                ) : null}

                <Button
                  disabled
                  title="Fit analysis is the next build step after the job catalog."
                >
                  <Sparkles aria-hidden="true" />
                  Check fit
                </Button>
              </div>

              <p className="text-muted text-sm leading-6">
                Fit analysis arrives in the next build step. It will mark each
                requirement as supported, partially supported, not evidenced, or
                not eligible — using only facts you have verified.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Where this came from</CardTitle>
              <CardDescription>
                Provenance is shown on every job, including when it was checked.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-ink-700 space-y-3 text-sm">
              <p className="flex items-start gap-2.5">
                <ShieldCheck
                  className="text-accent-700 mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {isPasted ? (
                    "You pasted this description. It is private to your account."
                  ) : (
                    <>
                      Imported from{" "}
                      {job.sourceTermsUrl ? (
                        <a
                          href={job.sourceTermsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="focus-visible:outline-focus rounded-sm font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          {job.sourceName ?? "the source"}
                        </a>
                      ) : (
                        (job.sourceName ?? "a curated list")
                      )}
                      .
                    </>
                  )}
                </span>
              </p>

              <dl className="space-y-2">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted">Posted</dt>
                  <dd>{formatDate(job.postedAt)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted">Added</dt>
                  <dd>{formatDate(job.fetchedAt)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted">Listing ends</dt>
                  <dd>{formatDate(job.expiresAt)}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Next step</CardTitle>
            </CardHeader>
            <CardContent className="text-ink-700 space-y-3 text-sm leading-6">
              <p className="flex items-start gap-2.5">
                <CalendarDays
                  className="text-accent-700 mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                Save the role now. You can check your fit and prepare an
                application once those steps are enabled.
              </p>
              <p className="bg-paper-100 text-muted rounded-sm p-3">
                Saving adds it to your applications with the status{" "}
                <strong className="text-ink-900">Saved</strong>. Nothing is sent
                anywhere.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
