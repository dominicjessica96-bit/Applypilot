import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Search } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { ApplicationStatus } from "@/lib/db/schema";
import { listApplications } from "@/lib/repositories/applications";
import { requireSession } from "@/lib/session";

// Reads the session and the user's data on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Applications",
};

const statusMeta: Record<
  ApplicationStatus,
  {
    label: string;
    variant: "neutral" | "accent" | "success" | "warning" | "danger" | "info";
  }
> = {
  saved: { label: "Saved", variant: "neutral" },
  preparing: { label: "Preparing", variant: "accent" },
  ready: { label: "Ready to submit", variant: "accent" },
  applied: { label: "Applied", variant: "info" },
  interview: { label: "Interview", variant: "info" },
  offer: { label: "Offer", variant: "success" },
  rejected: { label: "Rejected", variant: "neutral" },
  withdrawn: { label: "Withdrawn", variant: "neutral" },
};

const dateFormat = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" });

export default async function ApplicationsPage() {
  const { user } = await requireSession();
  const applications = await listApplications(user.id);

  const counts = applications.reduce<Record<string, number>>(
    (accumulator, application) => {
      accumulator[application.status] =
        (accumulator[application.status] ?? 0) + 1;
      return accumulator;
    },
    {},
  );

  return (
    <>
      <PageHeader
        eyebrow="Track"
        title="Applications"
        description="Every application you prepare, with the status you set. We never submit on your behalf."
        actions={
          <Button asChild variant="secondary">
            <Link href="/jobs">
              <Search aria-hidden="true" />
              Find jobs
            </Link>
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        {(
          [
            ["saved", "Saved"],
            ["preparing", "Preparing"],
            ["applied", "Applied"],
            ["offer", "Offers"],
          ] as const
        ).map(([status, label]) => (
          <Card key={status}>
            <CardContent className="pt-5 sm:pt-6">
              <p className="text-muted text-sm">{label}</p>
              <p className="text-heading mt-1 font-mono text-2xl font-semibold">
                {counts[status] ?? 0}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All applications</CardTitle>
          <CardDescription>Sorted by the most recent change.</CardDescription>
        </CardHeader>
        <CardContent>
          {applications.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Nothing here yet"
              description="Save a job from your job list to start an application. You will review every line before anything is sent."
              action={
                <Button asChild size="sm">
                  <Link href="/jobs">Browse jobs</Link>
                </Button>
              }
            />
          ) : (
            <ul className="divide-line divide-y">
              {applications.map((application) => {
                const meta = statusMeta[application.status];

                return (
                  <li
                    key={application.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                  >
                    <div className="min-w-0">
                      <p className="text-ink-950 text-sm font-medium">
                        <Link
                          href={`/applications/${application.id}`}
                          className="hover:text-accent-700 focus-visible:outline-focus rounded-sm underline-offset-2 hover:underline focus-visible:outline-2"
                        >
                          {application.notes || "Application draft"}
                        </Link>
                      </p>
                      <p className="text-data text-muted mt-0.5 font-mono">
                        Job {application.jobId.slice(0, 8)} · Updated{" "}
                        {dateFormat.format(application.updatedAt)}
                      </p>
                      {application.appliedAt ? (
                        <p className="text-muted mt-1 text-sm">
                          Submitted {dateFormat.format(application.appliedAt)}
                        </p>
                      ) : null}
                    </div>
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
