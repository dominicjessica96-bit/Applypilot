import { buildAccountExport } from "@/lib/account/export";
import { recordAuditEvent } from "@/lib/repositories/audit";
import { getProfile } from "@/lib/repositories/profiles";
import { rateLimit } from "@/lib/security/rate-limit";
import { requestContextFrom } from "@/lib/security/request";
import { logFailure } from "@/lib/security/log";
import { getSession } from "@/lib/session";

export const ACCOUNT_EXPORT_RATE_LIMIT = {
  limit: 5,
  windowMs: 60 * 60 * 1000,
} as const;

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/account/export
 *
 * Returns a JSON copy of the signed-in user's own data. Requires a real
 * session (not just a cookie) and is rate-limited per account.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  const profile = await getProfile(session.user.id);
  if (profile?.deletedAt) {
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  const limit = rateLimit({
    key: `account-export:${session.user.id}`,
    limit: ACCOUNT_EXPORT_RATE_LIMIT.limit,
    windowMs: ACCOUNT_EXPORT_RATE_LIMIT.windowMs,
  });

  if (!limit.ok) {
    const retryAfter = Math.max(
      1,
      Math.ceil((limit.resetAt - Date.now()) / 1000),
    );
    return Response.json(
      {
        error: "rate_limited",
        message: "Too many data exports. Try again later.",
      },
      {
        status: 429,
        headers: { ...NO_STORE, "Retry-After": String(retryAfter) },
      },
    );
  }

  try {
    const data = await buildAccountExport(session.user.id);
    if (!data) {
      return Response.json(
        { error: "unauthorized" },
        { status: 401, headers: NO_STORE },
      );
    }

    const context = requestContextFrom(request.headers);
    await recordAuditEvent({
      userId: session.user.id,
      action: "account.data_exported",
      recordType: "account",
      recordId: session.user.id,
      requestId: context.requestId,
      metadata: {
        applications: data.applications.length,
        cvFiles: data.cvFiles.length,
      },
    });

    const fileName = `applypilot-data-export-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;

    return new Response(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "X-Content-Type-Options": "nosniff",
        ...NO_STORE,
      },
    });
  } catch (error) {
    logFailure("account.export", error);

    return Response.json(
      { error: "export_failed", message: "The export could not be created." },
      { status: 500, headers: NO_STORE },
    );
  }
}
