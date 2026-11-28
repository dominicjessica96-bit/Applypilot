"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/repositories/audit";
import { requestContextFrom } from "@/lib/security/request";
import { requireSession } from "@/lib/session";

export async function revokeOtherSessionsAction(): Promise<void> {
  const { user } = await requireSession();
  const requestHeaders = await headers();
  const context = requestContextFrom(requestHeaders);

  await auth.api.revokeOtherSessions({ headers: requestHeaders });

  await recordAuditEvent({
    userId: user.id,
    action: "auth.other_sessions_revoked",
    requestId: context.requestId,
  });

  revalidatePath("/settings");
}
