import type { Metadata } from "next";
import Link from "next/link";
import { FileText, LockKeyhole, ShieldCheck } from "lucide-react";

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
import type { FactKind } from "@/lib/cv/types";
import {
  getCareerProfile,
  listFacts,
} from "@/lib/repositories/career-profiles";
import { listCvFiles } from "@/lib/repositories/cv-files";
import { requireSession } from "@/lib/session";

import { CvUpload } from "./cv-upload";
import { FactsReview, type FactView } from "./facts-review";
import { ProfileForm } from "./profile-form";

// Reads the session and the user's data on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Profile",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export default async function ProfilePage() {
  const { user, profile } = await requireSession();
  const [careerProfile, facts, cvFiles] = await Promise.all([
    getCareerProfile(user.id),
    listFacts(user.id),
    listCvFiles(user.id),
  ]);

  const links = profile.links ?? {};
  const latestCv = cvFiles[0] ?? null;
  const status = careerProfile?.status ?? "draft";

  const factViews: FactView[] = facts.map((fact) => ({
    id: fact.id,
    kind: fact.kind as FactKind,
    title: fact.title,
    organization: fact.organization,
    startDate: fact.startDate,
    endDate: fact.endDate,
    isCurrent: fact.isCurrent,
    location: fact.location,
    bullets: fact.bullets,
    skills: fact.skills,
    verified: fact.verified,
    confidence: fact.confidence,
    sourceQuote: fact.sourceQuote,
  }));

  return (
    <>
      <PageHeader
        eyebrow="Your details"
        title="Profile"
        description="These are the basics we use on application drafts. Nothing is shared until you review and submit it."
        actions={
          <Button asChild variant="secondary">
            <Link href="/preferences">Job preferences</Link>
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Contact and links</CardTitle>
            <CardDescription>
              Keep this current. Employers see only what you include in an
              application.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm
              defaults={{
                fullName: profile.fullName ?? user.name,
                headline: profile.headline ?? "",
                location: profile.location ?? "",
                phone: profile.phone ?? "",
                linkedin: links.linkedin ?? "",
                portfolio: links.portfolio ?? "",
                github: links.github ?? "",
              }}
            />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle>Career profile</CardTitle>
                <Badge
                  variant={
                    status === "verified"
                      ? "success"
                      : facts.length > 0
                        ? "warning"
                        : "neutral"
                  }
                >
                  {status === "verified"
                    ? "Verified"
                    : facts.length > 0
                      ? "In review"
                      : "Not started"}
                </Badge>
              </div>
              <CardDescription>
                The facts your applications must be grounded in.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {latestCv ? (
                <p className="text-muted flex items-start gap-2 text-sm">
                  <FileText
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    <span className="text-ink-900 font-medium">
                      {latestCv.originalName ?? "CV"}
                    </span>{" "}
                    · read {dateFormat.format(latestCv.createdAt)}
                  </span>
                </p>
              ) : null}

              <CvUpload willReplace={facts.length > 0} />

              <p className="text-muted text-sm leading-6">
                Your CV is stored privately and read once to build the facts
                below. Every fact keeps the line it came from, so you can check
                it before verifying.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Privacy</CardTitle>
            </CardHeader>
            <CardContent className="text-ink-700 space-y-3 text-sm leading-6">
              <p className="flex gap-2.5">
                <LockKeyhole
                  className="text-accent-700 mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                Your profile is readable only by your account.
              </p>
              <p className="flex gap-2.5">
                <ShieldCheck
                  className="text-accent-700 mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                Deleting your account removes your data and files.
              </p>
              <p>
                <Link
                  href="/privacy"
                  className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  Read the privacy notice
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <CardTitle>Career profile facts</CardTitle>
              <CardDescription>
                Check every entry against your CV. Applications only use facts
                you have verified.
              </CardDescription>
            </div>
            {facts.length > 0 ? (
              <p className="text-muted text-sm">
                <span className="text-data font-mono">{facts.length}</span>{" "}
                {facts.length === 1 ? "entry" : "entries"}
              </p>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <FactsReview
            facts={factViews}
            status={status}
            revision={careerProfile?.currentRevision ?? 0}
            verifiedAt={
              careerProfile?.verifiedAt
                ? dateFormat.format(careerProfile.verifiedAt)
                : null
            }
          />
        </CardContent>
      </Card>
    </>
  );
}
