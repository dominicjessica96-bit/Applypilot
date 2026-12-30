import type { Metadata } from "next";
import {
  Download,
  LogOut,
  ShieldCheck,
  Trash2,
  UserRoundX,
} from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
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
import { isEmailConfigured, isStorageConfigured } from "@/lib/env";
import { emailProvider } from "@/lib/email/send";
import { listAuditEvents } from "@/lib/repositories/audit";
import { storageProviderLabel } from "@/lib/storage/provider";
import { requireSession } from "@/lib/session";

import { revokeOtherSessionsAction } from "./actions";
import { DeleteAccountForm } from "./delete-account-form";

// Reads the session and the user's data on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Account settings",
};

const auditLabels: Record<string, string> = {
  "auth.sign_up": "Account created",
  "auth.sign_in": "Signed in",
  "auth.other_sessions_revoked": "Other sessions signed out",
  "account.delete_requested": "Account deletion requested",
  "account.data_exported": "Data export downloaded",
  "profile.updated": "Profile updated",
  "preferences.updated": "Preferences updated",
};

const dateTimeFormat = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

export default async function SettingsPage() {
  const { user, session } = await requireSession();
  const events = await listAuditEvents(user.id, 10);

  return (
    <>
      <PageHeader
        eyebrow="Your account"
        title="Settings"
        description="Manage access, review recent account activity, and delete your workspace."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>
              You sign in with email and password. We do not use social logins.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-muted text-sm">Name</dt>
                <dd className="text-ink-950 mt-0.5 text-sm font-medium">
                  {user.name}
                </dd>
              </div>
              <div>
                <dt className="text-muted text-sm">Email</dt>
                <dd className="text-ink-950 mt-0.5 flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="break-all">{user.email}</span>
                  {user.emailVerified ? (
                    <Badge variant="success">Verified</Badge>
                  ) : (
                    <Badge variant="warning">Unverified</Badge>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted text-sm">Member since</dt>
                <dd className="text-ink-950 mt-0.5 text-sm font-medium">
                  {new Intl.DateTimeFormat("en-NG", {
                    dateStyle: "long",
                  }).format(user.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-muted text-sm">Session expires</dt>
                <dd className="text-ink-950 mt-0.5 text-sm font-medium">
                  {dateTimeFormat.format(session.expiresAt)}
                </dd>
              </div>
            </dl>

            <div className="border-line flex flex-wrap gap-3 border-t pt-5">
              <form action={signOutAction}>
                <Button type="submit" variant="secondary">
                  <LogOut aria-hidden="true" />
                  Sign out
                </Button>
              </form>

              <form action={revokeOtherSessionsAction}>
                <Button type="submit" variant="ghost">
                  Sign out other devices
                </Button>
              </form>
            </div>
          </CardContent>
        </Card>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>Pilot status</CardTitle>
            <CardDescription>
              What is connected in this environment.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted">Email delivery</span>
              <Badge variant={isEmailConfigured ? "success" : "neutral"}>
                {emailProvider() === "resend"
                  ? "Resend"
                  : emailProvider() === "brevo"
                    ? "Brevo"
                    : "Dev console"}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted">File storage</span>
              <Badge variant={isStorageConfigured ? "success" : "warning"}>
                {isStorageConfigured
                  ? storageProviderLabel()
                  : "Not configured"}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted">Database</span>
              <Badge variant="success">PostgreSQL</Badge>
            </div>
            <p className="bg-paper-100 text-muted rounded-sm p-3">
              {isEmailConfigured
                ? `Verification and reset emails are sent through ${emailProvider() === "brevo" ? "Brevo" : "Resend"}.`
                : "Verification and reset links print in the server terminal until an email key is added."}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Recent account activity</CardTitle>
          <CardDescription>
            Security-relevant events for your account. We never store CV text or
            passwords here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-muted text-sm">No recorded activity yet.</p>
          ) : (
            <ul className="divide-line divide-y">
              {events.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <span className="text-ink-900 text-sm font-medium">
                    {auditLabels[event.action] ?? event.action}
                  </span>
                  <span className="text-data text-muted font-mono">
                    {dateTimeFormat.format(event.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Download className="text-accent-700 size-5" aria-hidden="true" />
            <CardTitle>Export your data</CardTitle>
          </div>
          <CardDescription>
            Download a JSON copy of your profile, verified facts, preferences,
            CV file metadata, applications, drafts, and recent account activity.
            CV files themselves stay in private storage and are not included in
            the download.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button asChild variant="secondary">
            <a href="/api/account/export" download>
              <Download aria-hidden="true" />
              Download my data (JSON)
            </a>
          </Button>
          <span className="text-muted text-sm">
            Exports are logged in your account activity. Limits apply to prevent
            abuse.
          </span>
        </CardContent>
      </Card>

      <Card className="border-danger-100 mt-6">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Trash2 className="text-danger-700 size-5" aria-hidden="true" />
            <CardTitle>Delete account</CardTitle>
          </div>
          <CardDescription>
            This closes your workspace, signs out every device, and schedules
            permanent removal of your profile, CV files, and applications within
            24 hours.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="border-danger-100 bg-danger-50 text-danger-800 flex items-start gap-2.5 rounded-sm border p-3 text-sm leading-6">
            <UserRoundX className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>
              This cannot be undone. Export anything you need before you
              continue. You can create a new account later with the same email.
            </p>
          </div>

          <DeleteAccountForm />

          <p className="text-muted flex items-center gap-2 text-sm">
            <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
            Deletion is recorded in the audit log without the contents of your
            data.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
