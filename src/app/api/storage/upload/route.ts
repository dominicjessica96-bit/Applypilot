import { logFailure } from "@/lib/security/log";
import {
  StorageKeyError,
  StorageNotConfiguredError,
  assertUserKey,
  putObject,
} from "@/lib/storage/blob";
import { MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import { getSession } from "@/lib/session";

const NO_STORE = { "Cache-Control": "no-store" };

const ALLOWED_UPLOAD_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

type BodyResult = { ok: true; bytes: Uint8Array } | { ok: false; status: 413 };

async function readLimitedBody(request: Request): Promise<BodyResult> {
  const lengthHeader = request.headers.get("content-length");

  if (lengthHeader) {
    const length = Number(lengthHeader);

    if (Number.isFinite(length) && length > MAX_UPLOAD_BYTES) {
      return { ok: false, status: 413 };
    }
  }

  if (!request.body) {
    return { ok: true, bytes: new Uint8Array() };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();

    if (done) break;
    if (!value) continue;

    total += value.byteLength;

    if (total > MAX_UPLOAD_BYTES) {
      await reader.cancel();
      return { ok: false, status: 413 };
    }

    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, bytes };
}

/**
 * PUT /api/storage/upload?key=users/<userId>/<file>
 *
 * Proxied upload target for providers without presigned PUT URLs (Netlify
 * Blobs). Requires a signed-in session, a key under that account's prefix, a
 * CV MIME type, and the same 10 MB ceiling as presigned uploads.
 */
export async function PUT(request: Request) {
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

  const contentType = (request.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (!ALLOWED_UPLOAD_TYPES.has(contentType)) {
    return Response.json(
      { error: "unsupported_type" },
      { status: 415, headers: NO_STORE },
    );
  }

  const body = await readLimitedBody(request);

  if (!body.ok) {
    return Response.json(
      { error: "file_too_large", maxBytes: MAX_UPLOAD_BYTES },
      { status: body.status, headers: NO_STORE },
    );
  }

  if (body.bytes.byteLength === 0) {
    return Response.json(
      { error: "empty_body" },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    await putObject({
      userId: session.user.id,
      key,
      body: body.bytes,
      contentType,
    });

    return Response.json({ ok: true }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return Response.json(
        { error: "storage_not_configured" },
        { status: 503, headers: NO_STORE },
      );
    }

    if (error instanceof StorageKeyError) {
      return Response.json(
        { error: "invalid_key" },
        { status: 403, headers: NO_STORE },
      );
    }

    logFailure("storage.upload", error);

    return Response.json(
      { error: "upload_failed" },
      { status: 500, headers: NO_STORE },
    );
  }
}
