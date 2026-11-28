import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";

// The landing page reads a deletion confirmation query parameter.
export const instant = false;

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <a href="#marketing-main" className="skip-link">
        Skip to content
      </a>

      <header className="border-line bg-paper-50/90 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="focus-visible:outline-focus flex items-center gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span
              className="bg-accent grid size-8 place-items-center rounded-sm text-sm font-semibold text-white"
              aria-hidden="true"
            >
              AP
            </span>
            <span className="text-ink-950 text-sm font-semibold">
              ApplyPilot
            </span>
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
            <Link
              href="/#how-it-works"
              className="text-ink-700 hover:bg-paper-100 hover:text-ink-950 focus-visible:outline-focus rounded-sm px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              How it works
            </Link>
            <Link
              href="/privacy"
              className="text-ink-700 hover:bg-paper-100 hover:text-ink-950 focus-visible:outline-focus rounded-sm px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Privacy
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/sign-up">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="marketing-main" className="flex flex-1 flex-col">
        {children}
      </main>

      <footer className="border-line bg-paper-50 mt-auto border-t">
        <div className="text-muted mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 py-8 text-sm sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className="bg-accent grid size-7 place-items-center rounded-sm text-xs font-semibold text-white"
                aria-hidden="true"
              >
                AP
              </span>
              <p>ApplyPilot · Evidence-grounded job applications.</p>
            </div>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
              <Link
                href="/privacy"
                className="hover:text-ink-900 focus-visible:outline-focus rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                Privacy
              </Link>
              <Link
                href="/terms"
                className="hover:text-ink-900 focus-visible:outline-focus rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                Terms
              </Link>
              <Link
                href="/design"
                className="hover:text-ink-900 focus-visible:outline-focus rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                Design system
              </Link>
            </nav>
          </div>
          <p className="border-line flex items-center gap-1.5 border-t pt-4">
            <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
            Built for Nigerian job seekers. Your workspace is private to your
            account.
          </p>
        </div>
      </footer>
    </div>
  );
}
