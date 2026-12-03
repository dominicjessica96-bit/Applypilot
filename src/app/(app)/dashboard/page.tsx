import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  ClipboardList,
  FileText,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";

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
import { ProgressSteps, type Step } from "@/components/ui/progress-steps";
import { listApplications } from "@/lib/repositories/applications";
import { getCareerProfile } from "@/lib/repositories/career-profiles";
import { getPreferences } from "@/lib/repositories/preferences";
import { requireSession } from "@/lib/session";

// Reads the session and the user's data on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Dashboard",
};

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there";
}

export default async function DashboardPage() {
  const { user, profile } = await requireSession();
  const userId = user.id;

  const [applications, preferences, careerProfile] = await Promise.all([
    listApplications(userId),
    getPreferences(userId),
    getCareerProfile(userId),
  ]);

  const saved = applications.filter((item) => item.status === "saved").length;
  const preparing = applications.filter(
    (item) => item.status === "preparing" || item.status === "ready",
  ).length;
  const submitted = applications.filter((item) =>
    ["applied", "interview", "offer", "rejected"].includes(item.status),
  ).length;

  const hasDetails = Boolean(profile.fullName);
  const hasVerifiedProfile = careerProfile?.status === "verified";
  const hasPreferences = Boolean(preferences);

  const steps: Step[] = [
    {
      label: "Add your details",
      description: "Your name, headline, and contact links.",
      status: hasDetails ? "complete" : "current",
    },
    {
      label: "Verify your career profile",
      description: "Upload a CV, then confirm every extracted fact.",
      status: hasVerifiedProfile
        ? "complete"
        : hasDetails
          ? "current"
          : "upcoming",
    },
    {
      label: "Set job preferences",
      description: "Titles, locations, work mode, and eligibility.",
      status: hasPreferences
        ? "complete"
        : hasVerifiedProfile
          ? "current"
          : "upcoming",
    },
    {
      label: "Browse and save jobs",
      description: "Sourced roles filtered by your preferences.",
      status: hasPreferences ? "current" : "upcoming",
    },
    {
      label: "Prepare and submit",
      description: "Review a tailored draft, then apply on the employer site.",
      status: "upcoming",
    },
  ];

  const stats = [
    { label: "Saved jobs", value: saved, icon: Briefcase },
    { label: "In preparation", value: preparing, icon: ClipboardList },
    { label: "Submitted", value: submitted, icon: FileText },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Your workspace"
        title={`Welcome, ${firstName(user.name)}`}
        description="Start with what you can prove. Everything here is private to your account."
        actions={
          <Button asChild>
            <Link href={hasDetails ? "/jobs" : "/profile"}>
              {hasDetails ? "Find jobs" : "Complete your profile"}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        }
      />

      {!hasDetails ? (
        <div className="border-accent-200 bg-accent-100 mb-6 flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <UserRound
              className="text-accent-800 mt-0.5 size-5 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="text-accent-800 text-sm font-medium">
                Add your basic details first
              </p>
              <p className="text-accent-700 mt-0.5 text-sm">
                It takes a minute. We use these details only on applications you
                review.
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href="/profile">Open profile</Link>
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent className="flex items-center justify-between gap-4 pt-5 sm:pt-6">
              <div>
                <p className="text-muted text-sm">{stat.label}</p>
                <p className="text-heading mt-1 font-mono text-2xl font-semibold">
                  {stat.value}
                </p>
              </div>
              <span className="bg-paper-100 text-ink-700 grid size-10 place-items-center rounded-sm">
                <stat.icon className="size-5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Your next steps</CardTitle>
              <Badge variant={hasVerifiedProfile ? "success" : "accent"}>
                {hasVerifiedProfile ? "Profile verified" : "In progress"}
              </Badge>
            </div>
            <CardDescription>
              Each step keeps your applications grounded in verified facts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProgressSteps steps={steps} label="Application preparation" />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>How we stay honest</CardTitle>
            </CardHeader>
            <CardContent className="text-ink-700 space-y-3 text-sm leading-6">
              <p className="flex gap-2.5">
                <ShieldCheck
                  className="text-accent-700 mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                Every generated line links to a fact you verified.
              </p>
              <p className="flex gap-2.5">
                <Sparkles
                  className="text-accent-700 mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                “Not evidenced” is shown plainly. We never invent experience.
              </p>
              <p className="flex gap-2.5">
                <FileText
                  className="text-accent-700 mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                You review and submit. We never apply on your behalf.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent applications</CardTitle>
              <CardDescription>
                Your five most recently updated applications.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {applications.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="No applications yet"
                  description="Save a job you are interested in to start tracking it."
                  action={
                    <Button asChild variant="secondary" size="sm">
                      <Link href="/jobs">Browse jobs</Link>
                    </Button>
                  }
                  className="px-4 py-8"
                />
              ) : (
                <ul className="divide-line divide-y">
                  {applications.slice(0, 5).map((application) => (
                    <li
                      key={application.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-ink-950 truncate text-sm font-medium">
                          {application.notes || "Application"}
                        </p>
                        <p className="text-muted text-sm">
                          Updated{" "}
                          {new Intl.DateTimeFormat("en-NG", {
                            dateStyle: "medium",
                          }).format(application.updatedAt)}
                        </p>
                      </div>
                      <Badge variant="neutral">{application.status}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
