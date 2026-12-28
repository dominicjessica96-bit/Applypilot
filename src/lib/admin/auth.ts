import { timingSafeEqual } from "node:crypto";

import { adminSecret, isAdminEmail } from "@/lib/env";

export function isAdminUser(email: string | null | undefined): boolean {
  return isAdminEmail(email);
}

/**
 * Checks the `Authorization: Bearer $ADMIN_SECRET` header used by cron and
 * monitoring jobs. Uses a constant-time comparison and stays closed when no
 * secret is configured.
 */
export function isAdminSecretAuthorised(request: Request): boolean {
  if (!adminSecret) return false;

  const provided = request.headers.get("authorization");
  if (!provided) return false;

  const expected = Buffer.from(`Bearer ${adminSecret}`);
  const actual = Buffer.from(provided);

  if (expected.length !== actual.length) return false;

  return timingSafeEqual(expected, actual);
}
