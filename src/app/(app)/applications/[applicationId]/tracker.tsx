"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, Clock, ExternalLink, Save } from "lucide-react";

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
import {
  APPLICATION_STATUS_LABELS,
  allowedNextStatuses,
  isApplicationStatus,
} from "@/lib/applications/status";
import type { ApplicationStatus } from "@/lib/db/schema";

import { initialFormState } from "../../form-state";
import {
  updateApplicationNotesAction,
  updateApplicationStatusAction,
} from "./actions";

type BadgeVariant =
  "neutral" | "accent" | "success" | "warning" | "danger" | "info";

const STATUS_VARIANTS: Record<ApplicationStatus, BadgeVariant> = {
  saved: "neutral",
  preparing: "accent",
  ready: "accent",
  applied: "info",
  interview: "info",
  offer: "success",
  rejected: "neutral",
  withdrawn: "neutral",
};

const dateFormat = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

export type TrackerTimelineEntry = {
  id: string;
  action: string;
  createdAt: string;
  metadata: Record<string, unknown> | null;
};

export type TrackerArtifactSummary = {
  kind: "cv" | "cover_letter";
  revision: number;
  canExport: boolean;
  updatedAt: string;
};

export type ApplicationTrackerProps = {
  application: {
    id: string;
    status: ApplicationStatus;
    appliedAt: string | null;
    createdAt: string;
    updatedAt: string;
    notes: string | null;
  };
  job: {
    title: string;
    company: string;
    location: string | null;
    sourceUrl: string | null;
  };
  artifacts: TrackerArtifactSummary[];
  timeline: TrackerTimelineEntry[];
};

const ACTION_LABELS: Record<string, string> = {
  "application.created": "Application started",
};

function timelineLabel(entry: TrackerTimelineEntry): string {
  if (entry.action === "application.status_changed") {
    const from = entry.metadata?.from;
    const to = entry.metadata?.to;

    if (isApplicationStatus(from) && isApplicationStatus(to)) {
      return `Status changed: ${APPLICATION_STATUS_LABELS[from]} → ${APPLICATION_STATUS_LABELS[to]}`;
    }

    return "Status changed";
  }

  return (
    ACTION_LABELS[entry.action] ??
    entry.action.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase())
  );
}

export function ApplicationTracker({
  application,
  job,
  artifacts,
  timeline,
}: ApplicationTrackerProps) {
  const [statusState, statusFormAction, statusPending] = useActionState(
    updateApplicationStatusAction,
    initialFormState,
  );
  const [notesState, notesFormAction, notesPending] = useActionState(
    updateApplicationNotesAction,
    initialFormState,
  );
  const [confirmApplied, setConfirmApplied] = useState(false);

  const nextStatuses = allowedNextStatuses(application.status);
  const otherNextStatuses = nextStatuses.filter(
    (status) => !(application.status === "ready" && status === "applied"),
  );
  const chronological = [...timeline].reverse();

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>Application tracker</CardTitle>
            <CardDescription>
              {job.title} · {job.company}
              {job.location ? ` · ${job.location}` : ""}
            </CardDescription>
          </div>
          <Badge variant={STATUS_VARIANTS[application.status]}>
            {APPLICATION_STATUS_LABELS[application.status]}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="text-muted text-xs">
              Started {dateFormat.format(new Date(application.createdAt))} ·
              Updated {dateFormat.format(new Date(application.updatedAt))}
              {application.appliedAt
                ? ` · Applied ${dateFormat.format(new Date(application.appliedAt))}`
                : ""}
            </div>

            <div className="space-y-2">
              <p className="text-muted text-xs font-medium tracking-wide uppercase">
                Apply on the employer site
              </p>
              {job.sourceUrl ? (
                <Button asChild variant="secondary" size="sm">
                  <a
                    href={job.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink aria-hidden="true" />
                    Open original posting
                  </a>
                </Button>
              ) : (
                <p className="text-muted text-xs">
                  This posting has no safe external link. Use the original
                  source you saved it from.
                </p>
              )}
              <p className="text-muted text-xs">
                We never submit on your behalf. Download your files, apply on
                the employer&apos;s site, then record it here.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-muted text-xs font-medium tracking-wide uppercase">
                Status
              </p>

              {statusState.message ? (
                <Alert
                  tone={statusState.status === "success" ? "success" : "danger"}
                >
                  {statusState.message}
                </Alert>
              ) : null}

              {nextStatuses.length === 0 ? (
                <p className="text-muted text-sm">
                  This application is closed. No further status changes.
                </p>
              ) : (
                <div className="space-y-3">
                  {application.status === "ready" ? (
                    confirmApplied ? (
                      <div className="border-accent-200 bg-accent-25 space-y-2 rounded-md border p-3">
                        <p className="text-ink-900 text-sm">
                          Confirm you submitted this application on the
                          employer&apos;s site. Today&apos;s date will be
                          recorded as the applied date.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <form action={statusFormAction}>
                            <input
                              type="hidden"
                              name="applicationId"
                              value={application.id}
                            />
                            <input
                              type="hidden"
                              name="status"
                              value="applied"
                            />
                            <Button
                              type="submit"
                              size="sm"
                              disabled={statusPending}
                            >
                              <CheckCircle2 aria-hidden="true" />
                              {statusPending
                                ? "Saving…"
                                : "Confirm — I applied"}
                            </Button>
                          </form>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setConfirmApplied(false)}
                            disabled={statusPending}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setConfirmApplied(true)}
                        disabled={statusPending}
                      >
                        <CheckCircle2 aria-hidden="true" />
                        Mark as applied
                      </Button>
                    )
                  ) : null}

                  {otherNextStatuses.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {otherNextStatuses.map((status) => (
                        <form key={status} action={statusFormAction}>
                          <input
                            type="hidden"
                            name="applicationId"
                            value={application.id}
                          />
                          <input type="hidden" name="status" value={status} />
                          <Button
                            type="submit"
                            variant="secondary"
                            size="sm"
                            disabled={statusPending}
                          >
                            {status === "withdrawn"
                              ? "Withdraw"
                              : `Move to ${APPLICATION_STATUS_LABELS[status]}`}
                          </Button>
                        </form>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            <div>
              <p className="text-muted mb-1 text-xs font-medium tracking-wide uppercase">
                Documents
              </p>
              {artifacts.length === 0 ? (
                <p className="text-muted text-sm">
                  No documents generated yet.
                </p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {artifacts.map((artifact) => (
                    <li
                      key={artifact.kind}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="text-ink-900">
                        {artifact.kind === "cv" ? "Resume" : "Cover letter"} ·
                        Revision {artifact.revision}
                      </span>
                      <span
                        className={
                          artifact.canExport
                            ? "text-success-700 text-xs"
                            : "text-danger-700 text-xs"
                        }
                      >
                        {artifact.canExport ? "ready" : "blocked"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div>
            <p className="text-muted mb-2 text-xs font-medium tracking-wide uppercase">
              Timeline
            </p>
            <ol className="border-line space-y-3 border-l pl-4">
              {chronological.map((entry) => (
                <li key={entry.id} className="relative">
                  <span className="bg-accent absolute top-1.5 -left-[21px] size-2 rounded-full" />
                  <p className="text-ink-900 text-sm">{timelineLabel(entry)}</p>
                  <p className="text-muted mt-0.5 flex items-center gap-1 text-xs">
                    <Clock className="size-3" aria-hidden="true" />
                    {dateTimeFormat.format(new Date(entry.createdAt))}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="border-line space-y-2 border-t pt-5">
          <p className="text-muted text-xs font-medium tracking-wide uppercase">
            Notes
          </p>
          {notesState.message ? (
            <Alert
              tone={notesState.status === "success" ? "success" : "danger"}
            >
              {notesState.message}
            </Alert>
          ) : null}
          <form action={notesFormAction} className="space-y-2">
            <input type="hidden" name="applicationId" value={application.id} />
            <textarea
              name="notes"
              defaultValue={application.notes ?? ""}
              rows={3}
              maxLength={2000}
              placeholder="Recruiter name, referral, interview dates, follow-up reminders…"
              className="border-line bg-surface focus:border-accent w-full rounded-md border px-3 py-2 text-sm focus:outline-none"
              aria-label="Application notes"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted text-xs">
                Private to your account. Never submitted anywhere.
              </span>
              <Button type="submit" size="sm" disabled={notesPending}>
                <Save aria-hidden="true" />
                {notesPending ? "Saving…" : "Save notes"}
              </Button>
            </div>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
