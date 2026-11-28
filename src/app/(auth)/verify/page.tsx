import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";

import { Alert } from "@/components/ui/alert";

import { ResendVerificationForm } from "./resend-verification-form";

export const instant = false;

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Resend the ApplyPilot verification link.",
};

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; status?: string }>;
}) {
  const params = await searchParams;

  return (
    <div>
      <div className="mb-6">
        <span className="bg-accent-100 text-accent-800 grid size-12 place-items-center rounded-full">
          <MailCheck className="size-6" aria-hidden="true" />
        </span>
        <h1 className="text-h1 text-heading mt-4">Verify your email</h1>
        <p className="text-muted mt-2 text-sm leading-6">
          Verification keeps your workspace private and makes password reset
          possible. The link expires after 15 minutes.
        </p>
      </div>

      {params.status === "success" ? (
        <Alert tone="success" title="Email verified" className="mb-5">
          Your account is ready.{" "}
          <Link
            href="/sign-in"
            className="focus-visible:outline-focus rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Sign in
          </Link>
          .
        </Alert>
      ) : null}

      <div className="border-line bg-surface rounded-lg border p-5 shadow-sm sm:p-6">
        <ResendVerificationForm defaultEmail={params.email} />
      </div>

      <div className="border-line bg-paper-100 text-muted mt-5 rounded-md border p-4 text-sm leading-6">
        <p className="text-ink-900 font-medium">Where is the email?</p>
        <p className="mt-1">
          Check your inbox and spam folder. In local development, the link is
          printed in the terminal running <code>npm run dev</code> instead of
          being sent.
        </p>
      </div>
    </div>
  );
}
