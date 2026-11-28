import type { Metadata } from "next";

import { AppShell } from "@/components/app/app-shell";
import { requireSession } from "@/lib/session";

// This tree reads the session on every request. It has no static shell.
export const instant = false;

export const metadata: Metadata = {
  title: {
    default: "Dashboard",
    template: "%s · ApplyPilot",
  },
};

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { user } = await requireSession();

  return (
    <AppShell name={user.name} email={user.email}>
      {children}
    </AppShell>
  );
}
