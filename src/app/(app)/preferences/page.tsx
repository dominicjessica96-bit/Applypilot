import type { Metadata } from "next";
import Link from "next/link";
import { Search, ShieldCheck } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getPreferences } from "@/lib/repositories/preferences";
import { requireSession } from "@/lib/session";

import { PreferencesForm } from "./preferences-form";

// Reads the session and the user's data on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Job preferences",
};

export default async function PreferencesPage() {
  const { user } = await requireSession();
  const preferences = await getPreferences(user.id);

  return (
    <>
      <PageHeader
        eyebrow="What you want"
        title="Job preferences"
        description="Tell us the roles worth showing you. These choices shape matching; they do not change your verified profile."
        actions={
          <Button asChild variant="secondary">
            <Link href="/jobs">
              <Search aria-hidden="true" />
              View jobs
            </Link>
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Search preferences</CardTitle>
            <CardDescription>
              Empty fields mean “no preference”, not “exclude everything”.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PreferencesForm
              defaults={{
                titles: preferences?.titles ?? [],
                locations: preferences?.locations ?? [],
                workModes: preferences?.workModes ?? [],
                minYears:
                  preferences?.minYears === null ||
                  preferences?.minYears === undefined
                    ? ""
                    : String(preferences.minYears),
                maxYears:
                  preferences?.maxYears === null ||
                  preferences?.maxYears === undefined
                    ? ""
                    : String(preferences.maxYears),
                authorization: preferences?.authorization ?? "",
                excludedCompanies: preferences?.excludedCompanies ?? [],
              }}
            />
          </CardContent>
        </Card>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>How preferences are used</CardTitle>
          </CardHeader>
          <CardContent className="text-ink-700 space-y-4 text-sm leading-6">
            <p className="flex gap-2.5">
              <Search
                className="text-accent-700 mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              We match titles, locations, and work mode against listed jobs.
            </p>
            <p className="flex gap-2.5">
              <ShieldCheck
                className="text-accent-700 mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              Eligibility problems are shown as “Not eligible”, never hidden
              without explanation.
            </p>
            <p className="bg-paper-100 text-muted rounded-sm p-3">
              Excluded companies are filtered out before jobs reach your list.
              You can review and change this list at any time.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
