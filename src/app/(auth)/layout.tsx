import Link from "next/link";
import { ShieldCheck } from "lucide-react";

// Auth pages read search params for messages and redirect targets.
export const instant = false;

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="bg-paper-50 flex min-h-full flex-1 flex-col">
      <a href="#auth-main" className="skip-link">
        Skip to content
      </a>

      <header className="border-line bg-surface border-b">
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

          <Link
            href="/"
            className="text-muted hover:text-ink-900 focus-visible:outline-focus rounded-sm text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Back to home
          </Link>
        </div>
      </header>

      <main
        id="auth-main"
        className="mx-auto flex w-full max-w-[1200px] flex-1 items-start justify-center px-4 py-10 sm:px-6 sm:py-14 lg:px-8"
      >
        <div className="w-full max-w-md">{children}</div>
      </main>

      <footer className="border-line border-t">
        <div className="text-muted mx-auto flex w-full max-w-[1200px] flex-col gap-2 px-4 py-6 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="flex items-center gap-1.5">
            <ShieldCheck className="size-4" aria-hidden="true" />
            Your workspace is private to your account.
          </p>
          <p className="flex gap-4">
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
          </p>
        </div>
      </footer>
    </div>
  );
}
