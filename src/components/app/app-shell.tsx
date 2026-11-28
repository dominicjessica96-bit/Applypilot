import Link from "next/link";
import { LogOut, Settings } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

import { DesktopNav, MobileTabs } from "./nav-links";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) return "AP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({
  name,
  email,
  children,
}: {
  name: string;
  email: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-paper-50 flex min-h-full flex-1 flex-col">
      <a href="#app-main" className="skip-link">
        Skip to content
      </a>

      <header className="border-line bg-surface/95 sticky top-0 z-30 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link
              href="/dashboard"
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

            <DesktopNav />
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className="border-line-strong bg-paper-100 text-ink-800 grid size-9 place-items-center rounded-full border text-xs font-semibold"
              title={email}
              aria-hidden="true"
            >
              {initials(name)}
            </span>
            <span className="sr-only">Signed in as {name}</span>

            <Button asChild variant="ghost" size="icon">
              <Link href="/settings" aria-label="Account settings">
                <Settings aria-hidden="true" />
              </Link>
            </Button>

            <form action={signOutAction}>
              <Button
                type="submit"
                variant="ghost"
                size="icon"
                aria-label="Sign out"
              >
                <LogOut aria-hidden="true" />
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main
        id="app-main"
        className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 pb-24 sm:px-6 sm:py-8 lg:px-8 lg:py-10 lg:pb-10"
      >
        {children}
      </main>

      <MobileTabs />
    </div>
  );
}
