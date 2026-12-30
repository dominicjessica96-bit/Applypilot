import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isAdminUser } from "@/lib/admin/auth";
import { getAdminMetrics } from "@/lib/admin/metrics";
import { requireSession } from "@/lib/session";

// Reads the session and live aggregate counts on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Pilot metrics",
};

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-muted text-sm">{label}</dt>
      <dd className="text-ink-950 text-data mt-0.5 font-semibold">
        {value.toLocaleString("en-NG")}
      </dd>
    </div>
  );
}

export default async function AdminMetricsPage() {
  const { user } = await requireSession();

  // Non-admin accounts see the same 404 as any unknown route.
  if (!isAdminUser(user.email)) notFound();

  const metrics = await getAdminMetrics();
  const statuses = Object.entries(metrics.applications.byStatus).sort(
    (a, b) => b[1] - a[1],
  );

  return (
    <>
      <PageHeader
        eyebrow="Admin only"
        title="Pilot metrics"
        description="Live aggregate counts from the production database. No personal data or CV content is shown here."
        actions={
          <Button asChild variant="secondary">
            <Link href="/admin/jobs">Import jobs</Link>
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Users</CardTitle>
            <CardDescription>
              Accounts, verification, deletions, and recent sign-ups.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4">
              <Stat label="Total accounts" value={metrics.users.total} />
              <Stat label="Email verified" value={metrics.users.verified} />
              <Stat
                label="New in last 7 days"
                value={metrics.users.newLast7Days}
              />
              <Stat label="Deletion requested" value={metrics.users.deleted} />
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Career profiles</CardTitle>
            <CardDescription>
              Verified profiles, facts, and uploaded CV files.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-3 gap-4">
              <Stat
                label="Verified profiles"
                value={metrics.career.verifiedProfiles}
              />
              <Stat label="Facts" value={metrics.career.facts} />
              <Stat label="CV files" value={metrics.career.cvFiles} />
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Jobs and matches</CardTitle>
            <CardDescription>
              Catalog size and cached match analyses.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-3 gap-4">
              <Stat label="Active jobs" value={metrics.jobs.active} />
              <Stat label="Total jobs" value={metrics.jobs.total} />
              <Stat label="Match analyses" value={metrics.jobs.matchAnalyses} />
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Applications and drafts</CardTitle>
            <CardDescription>
              Tracker volume, grounding gate, and export activity.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Stat label="Applications" value={metrics.applications.total} />
              <Stat label="Artifacts" value={metrics.applications.artifacts} />
              <Stat
                label="Blocked drafts"
                value={metrics.applications.blockedArtifacts}
              />
              <Stat label="File exports" value={metrics.applications.exports} />
              <Stat
                label="Data exports"
                value={metrics.applications.dataExports}
              />
            </dl>

            {statuses.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {statuses.map(([status, total]) => (
                  <Badge key={status} variant="neutral">
                    {status}: {total}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-muted text-sm">No applications yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-muted mt-6 text-sm">
        Snapshot generated{" "}
        <time dateTime={metrics.generatedAt}>
          {new Intl.DateTimeFormat("en-NG", {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(metrics.generatedAt))}
        </time>
        . For automated monitoring, call <code>/api/admin/metrics</code> with{" "}
        <code>Authorization: Bearer $ADMIN_SECRET</code>.
      </p>
    </>
  );
}
