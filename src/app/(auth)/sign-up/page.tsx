import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import { redirectIfSignedIn } from "@/lib/session";

import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = {
  title: "Create your account",
  description:
    "Create a private ApplyPilot workspace and start with a verified career profile.",
};

export default async function SignUpPage() {
  await redirectIfSignedIn();

  return (
    <div>
      <div className="mb-6">
        <p className="text-micro text-accent-700 tracking-[0.14em] uppercase">
          Private workspace
        </p>
        <h1 className="text-h1 text-heading mt-2">Create your account</h1>
        <p className="text-muted mt-2 text-sm leading-6">
          Start with a CV, review the facts we extract, then check real jobs
          against what you have verified.
        </p>
      </div>

      <div className="border-line bg-surface rounded-lg border p-5 shadow-sm sm:p-6">
        <SignUpForm />
      </div>

      <div className="text-muted mt-5 flex items-start gap-2.5 text-sm leading-6">
        <ShieldCheck
          className="text-accent-700 mt-0.5 size-4 shrink-0"
          aria-hidden="true"
        />
        <p>
          We never invent experience and we never submit an application for you.
          You can delete your account and its files at any time. Read the{" "}
          <Link
            href="/privacy"
            className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            privacy notice
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
