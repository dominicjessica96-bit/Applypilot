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
import { StatusPill } from "@/components/domain/status-pill";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FitSummary } from "@/components/domain/fit-summary";
import { mayBeClosed, summarize } from "@/lib/jobs/normalize";
import { WORK_MODE_LABELS, isWorkMode } from "@/lib/jobs/types";
import { getJobForUser, getSavedJobIds } from "@/lib/repositories/jobs";
import { requireSession } from "@/lib/session";

import { SaveJobButton } from "../save-job-button";

import { getFitAnalysisForJob } from "@/lib/repositories/fit";
import type { FitAnalysisResult, FitAnalysisView } from "@/lib/fit/types";
import type { FitCriterion } from "@/lib/fit/types";
import { fitStatusFromCriteria } from "@/lib/fit/types";

export const FIT_ANALYZER_VERSION = "deterministic-v1";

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

// Compute fit button separately to avoid complex JSX inside CardContent
function getFitButton(
  canCheckFit: boolean,
  fitAnalysis: FitAnalysisView,
  jobId: string,
): React.ReactNode {
  if (canCheckFit) {
    if (fitAnalysis.state === "not-found") {
      return (
        <Button disabled>
          <Sparkles aria-hidden="true" /> Check fit
        </Button>
      );
    }
    if (fitAnalysis.state === "profile-not-ready") {
      return (
        <Button asChild variant="secondary">
          <Link href={`/profile/${jobId}`}>
            <Sparkles aria-hidden="true" /> Check fit
          </Link>
        </Button>
      );
    }
    return (
      <Button asChild variant="primary">
        <Link href={`/jobs/${jobId}/fit`}>
          <Sparkles aria-hidden="true" /> Review fit
        </Link>
      </Button>
    );
  }
  return (
    <Button asChild variant="secondary">
      <Link href={`/jobs/${jobId}/fit`}>
        <Sparkles aria-hidden="true" /> Review fit
      </Link>
    </Button>
  );
}

// Compute next step content separately
function getNextStepContent(
  canCheckFit: boolean,
  fitAnalysis: FitAnalysisView,
): React.ReactNode {
  if (canCheckFit) {
    if (fitAnalysis.state === "not-found") {
      return (
        <p>This job is not visible to you (it was pasted by another user).</p>
      );
    }
    if (fitAnalysis.state === "profile-not-ready") {
      return (
        <p>
          <strong>Profile not ready.</strong>{" "}
          {fitAnalysis.reason === "empty"
            ? "Add facts to your profile, then verify it."
            : "Edit your profile facts. Changes set status back to draft."}
        </p>
      );
    }
  }
  if (fitAnalysis.state === "ready") {
    return (
      <p>
        Save the role now. You can check your fit and prepare an application
        once those steps are enabled.
      </p>
    );
  }
  return (
    <>
      <p>
        Save the role now. Once enabled, you can check your fit and prepare an
        application.
      </p>
      <p className="bg-paper-100 text-muted rounded-sm p-3">
        Saving adds it to your applications with the status{" "}
        <strong className="text-ink-900">Saved</strong>. Nothing is sent
        anywhere.
      </p>
    </>
  );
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

  // Run fit analysis for this user + job
  const fitAnalysis = await getFitAnalysisForJob(user.id, job.id, {
    now: new Date(),
  });

  // Determine if user can check fit (not the paste owner)
  const canCheckFit = user.id !== job.createdByUserId;

  // Compute fit button
  const fitButton = getFitButton(canCheckFit, fitAnalysis, jobId);

  return (
    <>
      <div className="mb-5">
        <Button asChild variant="ghost" size="sm">
          <Link href="/jobs">
            <ArrowLeft aria-hidden="true" /> Back to jobs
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
                      <Briefcase className="size-4" aria-hidden="true" />{" "}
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
                      Open original posting <ExternalLink aria-hidden="true" />
                    </a>
                  </Button>
                ) : null}

                {fitButton}
              </div>

              <div className="mt-6">
                <h2 className="text-ink-900 text-sm font-semibold">
                  Requirements breakdown
                </h2>

                {fitAnalysis.state === "ready" &&
                fitAnalysis.analysis?.criteria.length > 0 ? (
                  <ul className="space-y-3">
                    {fitAnalysis.analysis.criteria.map((criterion, i) => (
                      <li
                        key={criterion.id}
                        className="border-line flex flex-col gap-3 border-b py-4 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <p className="text-ink-900 text-sm font-medium">
                            {criterion.requirement}
                          </p>
                          {criterion.note && (
                            <p className="text-muted text-xs">
                              {criterion.note}
                            </p>
                          )}
                        </div>
                        <StatusPill
                          status={criterion.status}
                          className="self-start"
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted text-sm leading-6">
                    Check fit to see which requirements are supported by
                    evidence.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Where this came from</CardTitle>
                <CardDescription>
                  Provenance is shown on every job, including when it was
                  checked.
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
                {getNextStepContent(canCheckFit, fitAnalysis)}
              </CardContent>
            </Card>
          </div>
        </div>

        <div className="space-y-6">
          {fitAnalysis.state === "ready" &&
          fitAnalysis.analysis?.criteria.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Fit summary</CardTitle>
              </CardHeader>
              <CardContent className="text-ink-700 space-y-3 text-sm">
                <FitSummary
                  supported={fitAnalysis.analysis.summary.supported}
                  partial={fitAnalysis.analysis.summary.partial}
                  notEvidenced={fitAnalysis.analysis.summary.notEvidenced}
                  notEligible={fitAnalysis.analysis.summary.notEligible}
                  status={fitStatusFromCriteria(fitAnalysis.analysis.criteria)}
                  verifiedAt={fitAnalysis.verifiedAt?.toISOString()}
                  className="mb-3"
                />
                <p className="text-muted text-xs leading-5">
                  Evidence counts about verified facts. No scores or
                  probabilities are shown.
                </p>
              </CardContent>
            </Card>
          ) : null}

          {fitAnalysis.state === "not-found" && (
            <Card>
              <CardHeader>
                <CardTitle>Job not found</CardTitle>
              </CardHeader>
              <CardContent className="text-ink-700">
                <p className="text-muted">
                  This job is not visible to your account. It may have been
                  pasted by another user.
                </p>
              </CardContent>
            </Card>
          )}

          {fitAnalysis.state === "profile-not-ready" && (
            <Card>
              <CardHeader>
                <CardTitle>Profile not ready</CardTitle>
              </CardHeader>
              <CardContent className="text-ink-700">
                <p className="text-muted">
                  {" "}
                  {fitAnalysis.reason === "empty"
                    ? "Add at least one fact to your profile before checking fit."
                    : "Edit your profile facts. Changes set status back to draft."}{" "}
                  <Link href="/profile">Go to profile</Link> to add or edit
                  facts, then <Link href="/verify">verify your profile</Link>.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
