import "server-only";

import type { Application, ApplicationStatus } from "@/lib/db/schema";
import {
  getApplication,
  updateApplicationStatus,
} from "@/lib/repositories/applications";
import { recordAuditEvent } from "@/lib/repositories/audit";

/**
 * Moves an application through the status state machine and appends the
 * transition to its timeline. Authorization is the first query; invalid moves
 * throw `InvalidStatusTransitionError` from the repository.
 */
export async function transitionApplicationStatus(input: {
  userId: string;
  applicationId: string;
  status: ApplicationStatus;
  requestId?: string;
}): Promise<Application | null> {
  const current = await getApplication(input.userId, input.applicationId);
  if (!current) return null;

  const updated = await updateApplicationStatus(
    input.userId,
    input.applicationId,
    input.status,
  );
  if (!updated) return null;

  if (current.status !== updated.status) {
    await recordAuditEvent({
      userId: input.userId,
      action: "application.status_changed",
      recordType: "application",
      recordId: input.applicationId,
      metadata: { from: current.status, to: updated.status },
      requestId: input.requestId,
    });
  }

  return updated;
}
