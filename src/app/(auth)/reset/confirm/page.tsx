import type { Metadata } from "next";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { ResetPasswordForm } from "./reset-password-form";

export const instant = false;

export const metadata: Metadata = {
  title: "Choose a new password",
  description: "Set a new password for your ApplyPilot account.",
};

export default async function ResetConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;

  if (!params.token) {
    return (
      <div>
        <h1 className="text-h1 text-heading">This link is incomplete</h1>
        <Alert tone="danger" title="No reset token" className="mt-4">
          Open the link from your reset email again, or request a new one.
        </Alert>
        <Button asChild className="mt-5 w-full">
          <Link href="/reset">Request a new link</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-h1 text-heading">Choose a new password</h1>
        <p className="text-muted mt-2 text-sm leading-6">
          Use at least 8 characters. Other sessions are signed out when you
          save.
        </p>
      </div>

      <div className="border-line bg-surface rounded-lg border p-5 shadow-sm sm:p-6">
        <ResetPasswordForm token={params.token} />
      </div>

      <p className="text-muted mt-5 text-center text-sm">
        Link expired?{" "}
        <Link
          href="/reset"
          className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Request another
        </Link>
        .
      </p>
    </div>
  );
}
