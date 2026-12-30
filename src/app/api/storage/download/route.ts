import { logFailure } from "@/lib/security/log";
import {
  StorageKeyError,
  StorageNotConfiguredError,
  assertUserKey,
  readObject,
  storageStatus,
} from "@/lib/storage/blob";
import { getSession } from "@/lib/session";

const NO_STORE = { "Cache-Control": "private, no-store" };

function contentTypeFor(key: string): string {
  const lower = key.toLowerCase();

  if (lower.endsWith(".pdf")) return "application/pdf";

  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  if (lower.endsWith(".txt")) return "text/plain; charset=utf-8";

  return "application/octet-stream";
}

function safeFileName(userId: string, key: string): string {
  const prefix = `users/${userId}/`;
  const remainder = key.startsWith(prefix) ? key.slice(prefix.length) : "";
  const lastSegment = remainder.split("/").pop() ?? "";

  const safe = lastSegment
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/^[.-]+/, "")
    .slice(0, 150);

  return safe || "download";
}

/**
 * GET /api/storage/download?key=users/<userId>/<file>
 *
 * Authenticated download target for providers without presigned GET URLs
 * (Netlify Blobs). The file is always served as an attachment with a strict
 * filename, generic error copy, and no caching so signed-in content is not
 * shared by intermediaries.
 */
export async function GET(request: Request) {
  const session = await getSession();

  if (!session) {
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";

  if (!key || key.length > 1024) {
    return Response.json(
      { error: "invalid_key" },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    assertUserKey(session.user.id, key);
  } catch (error) {
    if (error instanceof StorageKeyError) {
      return Response.json(
        { error: "invalid_key" },
        { status: 403, headers: NO_STORE },
      );
    }

    throw error;
  }

  if (storageStatus() !== "configured") {
    return Response.json(
      { error: "storage_not_configured" },
      { status: 503, headers: NO_STORE },
    );
  }

  let bytes: Uint8Array;

  try {
    bytes = await readObject(key);
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return Response.json(
        { error: "storage_not_configured" },
        { status: 503, headers: NO_STORE },
      );
    }

    logFailure("storage.download", error);

    return Response.json(
      { error: "not_found" },
      { status: 404, headers: NO_STORE },
    );
  }

  const fileName = safeFileName(session.user.id, key);

  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": contentTypeFor(key),
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Content-Length": String(bytes.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Referrer-Policy": "no-referrer",
      ...NO_STORE,
    },
  });
}
