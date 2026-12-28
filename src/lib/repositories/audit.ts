import { and, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { auditEvents, type AuditEvent } from "@/lib/db/schema";

export type AuditInput = {
  userId: string | null;
  action: string;
  recordType?: string;
  recordId?: string;
  /** Never include CV text, passwords, tokens, or full email bodies. */
  metadata?: Record<string, unknown>;
  requestId?: string;
};

export async function recordAuditEvent(input: AuditInput): Promise<AuditEvent> {
  const [event] = await db
    .insert(auditEvents)
    .values({
      userId: input.userId,
      action: input.action,
      recordType: input.recordType,
      recordId: input.recordId,
      metadata: input.metadata,
      requestId: input.requestId,
    })
    .returning();

  return event;
}

export async function listAuditEvents(
  userId: string,
  limit = 50,
): Promise<AuditEvent[]> {
  return db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.userId, userId))
    .orderBy(desc(auditEvents.createdAt))
    .limit(limit);
}

/**
 * Events for one application, newest first. Scoped by user id as well as record
 * id so another account can never read someone else's timeline.
 */
export async function listApplicationTimeline(
  userId: string,
  applicationId: string,
  limit = 100,
): Promise<AuditEvent[]> {
  return db
    .select()
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.userId, userId),
        eq(auditEvents.recordType, "application"),
        eq(auditEvents.recordId, applicationId),
      ),
    )
    .orderBy(desc(auditEvents.createdAt))
    .limit(limit);
}
