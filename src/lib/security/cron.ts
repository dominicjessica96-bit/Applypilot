/**
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. With no secret
 * configured every cron route stays closed rather than open.
 */
export function isCronAuthorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;

  if (!secret) return false;

  return request.headers.get("authorization") === `Bearer ${secret}`;
}
