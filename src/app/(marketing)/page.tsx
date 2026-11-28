import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Eye,
  FileCheck2,
  FileText,
  ListChecks,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// Reads the deletion confirmation query parameter.
export const instant = false;

export const metadata: Metadata = {
  title: "Evidence-grounded job applications",
  description:
    "Find relevant jobs, check your fit against a verified career profile, and prepare application materials you can defend line by line.",
};

const principles = [
  {
    icon: ShieldCheck,
    title: "Evidence over polish",
    description:
      "Every AI statement is tied to a fact in your verified profile. Provenance is normal, not technical.",
  },
  {
    icon: Eye,
    title: "Show uncertainty honestly",
    description:
      "“Not evidenced” is a first-class state. We never invent experience or imply odds.",
  },
  {
    icon: FileText,
    title: "You review and submit",
    description:
      "Prepare a tailored CV and note, review every line, then apply on the employer’s own site.",
  },
];

const steps = [
  {
    icon: FileCheck2,
    title: "1. Verify your facts",
    description:
      "Upload a CV and confirm each extracted role, skill, and date. Unverified facts never appear in an application.",
  },
  {
    icon: ListChecks,
    title: "2. Check real fit",
    description:
      "See each job requirement marked supported, partial, not evidenced, or not eligible — with the evidence behind it.",
  },
  {
    icon: UserCheck,
    title: "3. Prepare, review, submit",
    description:
      "Get a tailored draft with sources beside every claim. Edit it, export it, and apply on the employer’s site yourself.",
  },
];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const params = await searchParams;

  return (
    <>
      {params.deleted === "1" ? (
        <div className="border-line bg-surface border-b">
          <div className="mx-auto w-full max-w-[1200px] px-4 py-4 sm:px-6 lg:px-8">
            <Alert tone="info" title="Your workspace is closing">
              Your sessions were revoked and your data will be permanently
              removed within 24 hours. Thank you for trying ApplyPilot.
            </Alert>
          </div>
        </div>
      ) : null}

      <section className="border-line relative isolate overflow-hidden border-b">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_70%_at_50%_0%,var(--color-accent-100),transparent_70%)]"
        />
        <div className="mx-auto w-full max-w-[1200px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <Badge variant="accent">Private pilot · Nigeria</Badge>
          <h1 className="text-display-sm text-heading sm:text-display mt-5 max-w-3xl">
            Evidence-grounded applications, without the guesswork.
          </h1>
          <p className="text-muted mt-5 max-w-xl text-base leading-7 sm:text-lg">
            Find relevant jobs, check your fit against a verified career
            profile, and prepare application materials you can defend line by
            line.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/sign-up">
                Create a free account
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="secondary" size="lg">
              <Link href="/sign-in">I already have an account</Link>
            </Button>
          </div>
          <p className="text-muted mt-6 text-sm">
            Mobile-first, low-bandwidth, and calm by design. No credit card.
          </p>
        </div>
      </section>

      <section
        id="how-it-works"
        className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8"
      >
        <div className="max-w-2xl">
          <p className="text-micro text-accent-700 tracking-[0.14em] uppercase">
            How it works
          </p>
          <h2 className="text-h1 text-heading mt-2">
            Three steps, no invented experience.
          </h2>
          <p className="text-muted mt-3 text-base leading-7">
            ApplyPilot is built around a simple rule: if you cannot point to it
            in your verified profile, it does not go into an application.
          </p>
        </div>

        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {steps.map((step) => (
            <li
              key={step.title}
              className="border-line bg-surface rounded-md border p-5 shadow-sm"
            >
              <span className="bg-accent-100 text-accent-800 grid size-10 place-items-center rounded-sm">
                <step.icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="text-heading mt-4 text-base font-medium">
                {step.title}
              </h3>
              <p className="text-muted mt-1.5 text-sm leading-6">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-line bg-surface border-y">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-start">
            <div>
              <p className="text-micro text-accent-700 tracking-[0.14em] uppercase">
                Our rules
              </p>
              <h2 className="text-h1 text-heading mt-2">
                Built to be checked, not trusted blindly.
              </h2>
              <p className="text-muted mt-3 text-base leading-7">
                AI can write quickly. The harder problem is writing something
                true. These three rules decide what the product is allowed to
                do.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
              {principles.map((principle) => (
                <div
                  key={principle.title}
                  className="border-line bg-paper-50 flex gap-3 rounded-md border p-4"
                >
                  <span className="bg-accent-100 text-accent-800 grid size-9 shrink-0 place-items-center rounded-sm">
                    <principle.icon className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-heading text-sm font-medium">
                      {principle.title}
                    </h3>
                    <p className="text-muted mt-1 text-sm leading-6">
                      {principle.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8">
        <div className="border-line bg-surface rounded-lg border p-6 shadow-sm sm:p-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-h2 text-heading">
                Start with what you can prove.
              </h2>
              <p className="text-muted mt-2 max-w-xl text-sm leading-6">
                Create a private workspace, add your details, and be ready when
                CV verification and matching open.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/sign-up">
                  Get started
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="secondary" size="lg">
                <Link href="/sign-in">Sign in</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
