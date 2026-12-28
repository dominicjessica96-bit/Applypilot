import { z } from "zod";

import { env } from "@/lib/env";
import { ExportError, exportApplicationArtifact } from "@/lib/exports/service";
import { isSameOriginRequest } from "@/lib/security/origin";
import { getProfile } from "@/lib/repositories/profiles";
import { requestContextFrom } from "@/lib/security/request";
import { logFailure } from "@/lib/security/log";
import { getSession } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const exportRequestSchema = z.object({
  kind: z.enum(["cv", "cover_letter"]),
  format: z.enum(["docx", "pdf", "text"]),
});

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/applications/[applicationId]/export
 *
 * Body: `{ kind: "cv" | "cover_letter", format: "docx" | "pdf" | "text" }`.
 *
 * - `text` returns JSON `{ mode: "text", text, ... }` for "Copy as text".
 * - `docx` / `pdf` return JSON `{ mode: "signed_url", url, expiresAt }` when
 *   object storage is configured (5-minute URL), or the file bytes directly
 *   when storage is not configured (local development and tests).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ applicationId: string }> },
) {
  // CSRF/origin check before reading the body or touching account data.
  if (
    !isSameOriginRequest(request, [env.appUrl, env.BETTER_AUTH_URL], {
      allowMissingOrigin: false,
    })
  ) {
    return Response.json(
      { error: "forbidden_origin" },
      { status: 403, headers: NO_STORE },
    );
  }

  const session = await getSession();
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const profile = await getProfile(session.user.id);
  if (profile?.deletedAt) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const { applicationId } = await params;
  if (!UUID.test(applicationId)) {
    return Response.json(
      { error: "not_found", message: "That application could not be found." },
      { status: 404 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  const parsed = exportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  const context = requestContextFrom(request.headers);

  try {
    const result = await exportApplicationArtifact({
      userId: session.user.id,
      userEmail: session.user.email,
      userName: session.user.name,
      applicationId,
      kind: parsed.data.kind,
      format: parsed.data.format,
      requestId: context.requestId,
    });

    if (result.mode === "text") {
      return Response.json(
        {
          mode: "text",
          text: result.text,
          fileName: result.fileName,
          contentType: result.contentType,
          sizeBytes: result.sizeBytes,
          revision: result.revision,
        },
        { headers: NO_STORE },
      );
    }

    if (result.mode === "signed_url") {
      return Response.json(
        {
          mode: "signed_url",
          url: result.url,
          fileName: result.fileName,
          contentType: result.contentType,
          sizeBytes: result.sizeBytes,
          expiresAt: result.expiresAt,
          expiresInSeconds: result.expiresInSeconds,
          revision: result.revision,
        },
        { headers: NO_STORE },
      );
    }

    return new Response(new Uint8Array(result.bytes), {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Disposition": `attachment; filename="${result.fileName}"`,
        "Content-Length": String(result.sizeBytes),
        "X-Content-Type-Options": "nosniff",
        ...NO_STORE,
      },
    });
  } catch (error) {
    if (error instanceof ExportError) {
      if (error.code === "render_failed") {
        logFailure("export.render", error.detail ?? "render failed");
      }

      switch (error.code) {
        case "not_found":
          return Response.json(
            { error: "not_found", message: error.message },
            { status: 404, headers: NO_STORE },
          );
        case "artifact_missing":
          return Response.json(
            { error: "artifact_missing", message: error.message },
            { status: 409, headers: NO_STORE },
          );
        case "export_blocked":
          return Response.json(
            {
              error: "export_blocked",
              blockingCount: error.blockingCount,
              message: error.message,
            },
            { status: 409, headers: NO_STORE },
          );
        case "rate_limited":
          return Response.json(
            { error: "rate_limited", message: error.message },
            {
              status: 429,
              headers: {
                ...NO_STORE,
                "Retry-After": String(error.retryAfterSeconds),
              },
            },
          );
        case "render_failed":
          return Response.json(
            { error: "render_failed", message: error.message },
            { status: 500, headers: NO_STORE },
          );
        case "storage_unavailable":
          return Response.json(
            { error: "storage_unavailable", message: error.message },
            { status: 503, headers: NO_STORE },
          );
      }
    }

    logFailure("export.unexpected", error);

    return Response.json(
      { error: "export_failed" },
      { status: 500, headers: NO_STORE },
    );
  }
}
