import type { Metadata } from "next";

import { redirectIfSignedIn } from "@/lib/session";

import { SignInForm } from "./sign-in-form";

export const instant = false;

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your private ApplyPilot workspace.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string;
    reset?: string;
    deleted?: string;
  }>;
}) {
  const params = await searchParams;

  await redirectIfSignedIn(params.next);

  return (
    <div>
      <div className="mb-6">
        <p className="text-micro text-accent-700 tracking-[0.14em] uppercase">
          Welcome back
        </p>
        <h1 className="text-h1 text-heading mt-2">Sign in</h1>
        <p className="text-muted mt-2 text-sm leading-6">
          Continue with your verified profile, saved jobs, and application
          drafts.
        </p>
      </div>

      <div className="border-line bg-surface rounded-lg border p-5 shadow-sm sm:p-6">
        <SignInForm
          next={params.next}
          reset={params.reset === "1"}
          deleted={params.deleted === "1"}
        />
      </div>
    </div>
  );
}
