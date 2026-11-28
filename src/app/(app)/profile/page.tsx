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
import { EmptyState } from "@/components/ui/empty-state";
import { getCareerProfile } from "@/lib/repositories/career-profiles";
import { requireSession } from "@/lib/session";

import { ProfileForm } from "./profile-form";

// Reads the session and the user's data on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Profile",
};

export default async function ProfilePage() {
  const { user, profile } = await requireSession();
  const careerProfile = await getCareerProfile(user.id);
  const links = profile.links ?? {};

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
                    careerProfile?.status === "verified" ? "success" : "neutral"
                  }
                >
                  {careerProfile?.status === "verified"
                    ? "Verified"
                    : "Not started"}
                </Badge>
              </div>
              <CardDescription>
                The facts your applications must be grounded in.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <EmptyState
                icon={FileText}
                title="CV upload comes next"
                description="You will upload a CV, review every extracted fact, and mark each one verified. Applications cannot use unverified facts."
                className="px-4 py-8"
              />
              <p className="text-muted mt-3 text-sm leading-6">
                Until then, keep your contact details accurate. We do not
                generate content from an unverified profile.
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
    </>
  );
}
