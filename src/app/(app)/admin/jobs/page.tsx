import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isAdminUser } from "@/lib/admin/auth";
import { requireSession } from "@/lib/session";

import { JobImportForm } from "./import-form";

// Reads the session on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Import jobs",
};

export default async function AdminJobsPage() {
  const { user } = await requireSession();

  // Non-admin accounts see the same 404 as any unknown route.
  if (!isAdminUser(user.email)) notFound();

  return (
    <>
      <PageHeader
        eyebrow="Admin only"
        title="Import jobs"
        description="Upload a reviewed job posting CSV to the shared catalog. Nothing is published until you run a real import."
        actions={
          <Button asChild variant="secondary">
            <Link href="/admin/metrics">Pilot metrics</Link>
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Upload a curation CSV</CardTitle>
            <CardDescription>
              Import is idempotent: re-uploading the same rows updates existing
              postings instead of creating duplicates. A file with validation
              errors is rejected as a whole.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <JobImportForm />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>CSV format</CardTitle>
            <CardDescription>
              Generate a first-pass file with{" "}
              <code>npm run jobs:export-csv</code> and review it before
              uploading.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <p className="text-ink-950 font-medium">Required columns</p>
              <p className="text-muted mt-1">
                <code>title</code>, <code>company</code>,{" "}
                <code>source_url</code>
              </p>
            </div>
            <div>
              <p className="text-ink-950 font-medium">Optional columns</p>
              <p className="text-muted mt-1">
                <code>location</code>, <code>work_mode</code>{" "}
                (remote/hybrid/onsite), <code>employment_type</code>,{" "}
                <code>seniority</code>, <code>source_name</code>,{" "}
                <code>source_terms_url</code>, <code>posted_at</code>,{" "}
                <code>expires_at</code>, <code>description</code>
              </p>
            </div>
            <div>
              <p className="text-ink-950 font-medium">Example row</p>
              <pre className="bg-paper-100 text-ink-800 mt-1 overflow-x-auto rounded-sm p-3 text-xs">
                {`title,company,source_url,location,work_mode,expires_at
"Frontend Developer","Example Co","https://example.com/jobs/1","Remote - Nigeria","remote","2027-01-20"`}
              </pre>
            </div>
            <p className="text-muted">
              Full descriptions stay in the private database and are never
              rendered in full. Prefer HTML-free plain text; HTML tags in the
              description are stripped on import.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
