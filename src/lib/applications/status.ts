import type { ApplicationStatus } from "@/lib/db/schema";

export const APPLICATION_STATUSES = [
  "saved",
  "preparing",
  "ready",
  "applied",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
] as const satisfies readonly ApplicationStatus[];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  saved: "Saved",
  preparing: "Preparing",
  ready: "Ready to submit",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

/**
 * The application status state machine (plan §35). Terminal states have no
 * outgoing transitions; "applied" is reached only from "ready".
 */
export const ALLOWED_TRANSITIONS: Record<
  ApplicationStatus,
  readonly ApplicationStatus[]
> = {
  saved: ["preparing", "withdrawn"],
  preparing: ["saved", "ready", "withdrawn"],
  ready: ["preparing", "applied", "withdrawn"],
  applied: ["interview", "rejected", "withdrawn"],
  interview: ["offer", "rejected", "withdrawn"],
  offer: ["withdrawn"],
  rejected: [],
  withdrawn: [],
};

export function allowedNextStatuses(
  status: ApplicationStatus,
): ApplicationStatus[] {
  return [...ALLOWED_TRANSITIONS[status]];
}

export function isApplicationStatus(
  value: unknown,
): value is ApplicationStatus {
  return (
    typeof value === "string" &&
    (APPLICATION_STATUSES as readonly string[]).includes(value)
  );
}
