import { revalidateTag } from "next/cache";

import { isAdminSecretAuthorised, isAdminUser } from "@/lib/admin/auth";
import {
  MAX_JOB_CSV_BYTES,
  importJobCsv,
  jobImportErrorSummary,
} from "@/lib/jobs/import";
import { logFailure } from "@/lib/security/log";
import { getSession } from "@/lib/session";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/admin/jobs/import
 *
 * Admin session or `Authorization: Bearer $ADMIN_SECRET`. Accepts multipart
 * form data with `file` (CSV) and optional `dryRun=true`.
 */
export async function POST(request: Request) {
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

  let form: FormData;

  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "invalid_form" },
      { status: 400, headers: NO_STORE },
    );
  }

  const file = form.get("file");

  if (!file || typeof file === "string") {
    return Response.json(
      { error: "file_required" },
      { status: 400, headers: NO_STORE },
    );
  }

  if (file.size === 0) {
    return Response.json(
      { error: "empty_file" },
      { status: 400, headers: NO_STORE },
    );
  }

  if (file.size > MAX_JOB_CSV_BYTES) {
    return Response.json(
      { error: "file_too_large", maxBytes: MAX_JOB_CSV_BYTES },
      { status: 413, headers: NO_STORE },
    );
  }

  const dryRun = form.get("dryRun") === "true" || form.get("dryRun") === "on";

  try {
    const summary = await importJobCsv(await file.text(), { dryRun });

    if (summary.errors.length > 0) {
      return Response.json(
        {
          ok: false,
          error: "csv_errors",
          message: jobImportErrorSummary(summary),
          summary,
        },
        { status: 422, headers: NO_STORE },
      );
    }

    if (!dryRun) {
      revalidateTag("jobs", "max");
    }

    return Response.json({ ok: true, summary }, { headers: NO_STORE });
  } catch (error) {
    logFailure("admin.jobs_import", error);
    return Response.json(
      { error: "import_failed" },
      { status: 500, headers: NO_STORE },
    );
  }
}
