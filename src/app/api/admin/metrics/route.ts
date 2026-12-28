import { isAdminSecretAuthorised, isAdminUser } from "@/lib/admin/auth";
import { getAdminMetrics } from "@/lib/admin/metrics";
import { logFailure } from "@/lib/security/log";
import { getSession } from "@/lib/session";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/admin/metrics
 *
 * Allowed for an admin session (email listed in ADMIN_EMAILS) or a machine
 * caller presenting `Authorization: Bearer $ADMIN_SECRET`. Returns aggregate
 * counts only.
 */
export async function GET(request: Request) {
  const authorisedBySecret = isAdminSecretAuthorised(request);

  if (!authorisedBySecret) {
    const session = await getSession();
    if (!session || !isAdminUser(session.user.email)) {
      return Response.json(
        { error: "unauthorized" },
        { status: 401, headers: NO_STORE },
      );
    }
  }

  try {
    const metrics = await getAdminMetrics();
    return Response.json(metrics, { headers: NO_STORE });
  } catch (error) {
    logFailure("admin.metrics", error);
    return Response.json(
      { error: "metrics_unavailable" },
      { status: 500, headers: NO_STORE },
    );
  }
}
