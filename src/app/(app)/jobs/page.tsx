import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase, Search, SlidersHorizontal } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { getPreferences } from "@/lib/repositories/preferences";
import { requireSession } from "@/lib/session";

// Reads the session and the user's data on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Jobs",
};

export default async function JobsPage() {
  const { user } = await requireSession();
  const preferences = await getPreferences(user.id);

  return (
    <>
      <PageHeader
        eyebrow="Discover"
        title="Jobs"
        description="Roles are checked against your verified profile, so you can see what is supported before you spend time applying."
        actions={
          <Button asChild variant="secondary">
            <Link href="/preferences">
              <SlidersHorizontal aria-hidden="true" />
              Edit preferences
            </Link>
          </Button>
        }
      />

      <Alert
        tone="info"
        title="Matching opens after profile verification"
        className="mb-6"
      >
        Job matching is the next build step. It needs a verified career profile
        so results can cite your facts instead of guessing. Your preferences are
        already saved.
      </Alert>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Your job list</CardTitle>
            <CardDescription>
              Matched roles will appear here, newest and most relevant first.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={Briefcase}
              title="No matched jobs yet"
              description="Once matching is enabled, this list will show roles with a clear fit summary and the facts behind each match."
              action={
                <Button asChild variant="secondary" size="sm">
                  <Link href="/profile">Review your profile</Link>
                </Button>
              }
            />
          </CardContent>
        </Card>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>What you will see</CardTitle>
          </CardHeader>
          <CardContent className="text-ink-700 space-y-3 text-sm leading-6">
            <p className="flex gap-2.5">
              <Search
                className="text-accent-700 mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              Each requirement is marked supported, partially supported, not
              evidenced, or not eligible.
            </p>
            <p className="flex gap-2.5">
              <Briefcase
                className="text-accent-700 mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              Job descriptions stay linked to their original employer page.
            </p>
            <p className="bg-paper-100 text-muted rounded-sm p-3">
              {preferences
                ? "Your saved preferences will be applied when matching starts."
                : "Add preferences now so the first matches are relevant."}
            </p>
            {!preferences ? (
              <Button asChild size="sm" variant="secondary">
                <Link href="/preferences">Add preferences</Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
