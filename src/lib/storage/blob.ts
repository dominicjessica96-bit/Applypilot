import { randomUUID } from "node:crypto";

import {
  del,
  get,
  issueSignedToken,
  list,
  presignUrl,
  put,
} from "@vercel/blob";

import { isStorageConfigured } from "@/lib/env";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super(
      "File storage is not configured. Add BLOB_READ_WRITE_TOKEN to enable uploads.",
    );
    this.name = "StorageNotConfiguredError";
  }
}

export class StorageKeyError extends Error {
  constructor(message = "That storage key does not belong to this account.") {
    super(message);
    this.name = "StorageKeyError";
  }
}

/** CVs are small; anything larger is a mistake or an attack. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** A signed token is a bearer credential, so keep its life short. */
const MAX_URL_TTL_SECONDS = 15 * 60;

function requireStorage(): void {
  if (!isStorageConfigured) throw new StorageNotConfiguredError();
}

export function storageStatus(): "configured" | "not_configured" {
  return isStorageConfigured ? "configured" : "not_configured";
}

/**
 * Every object lives under the owner's prefix. The prefix is the only
 * authorization boundary for storage, so it is checked again before signing.
 */
export function buildUserKey(userId: string, fileName: string): string {
  if (!userId || userId.includes("/") || userId.includes("..")) {
    throw new StorageKeyError("Invalid account id for a storage key.");
  }

  const safeName =
    fileName
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .replace(/\.{2,}/g, ".")
      .replace(/^[.-]+/, "")
      .replace(/-+/g, "-")
      .slice(-120) || "file";

  return `users/${userId}/${randomUUID()}-${safeName}`;
}

export function assertUserKey(userId: string, key: string): void {
  if (!userId || userId.includes("/") || userId.includes("..")) {
    throw new StorageKeyError("Invalid account id for a storage key.");
  }

  const prefix = `users/${userId}/`;

  if (!key.startsWith(prefix)) {
    throw new StorageKeyError();
  }

  const remainder = key.slice(prefix.length);

  if (
    !remainder ||
    remainder.includes("..") ||
    remainder.startsWith("/") ||
    remainder.includes("\\")
  ) {
    throw new StorageKeyError();
  }
}

function urlExpiry(expiresIn?: number): number {
  const seconds = Math.min(
    expiresIn ?? MAX_URL_TTL_SECONDS,
    MAX_URL_TTL_SECONDS,
  );

  return Date.now() + seconds * 1000;
}

/**
 * Presigned PUT for the browser. The content type and size limit are embedded
 * in the signature, so the CDN rejects a body that does not match — the client
 * cannot talk its way past them.
 */
export async function createUploadUrl(input: {
  userId: string;
  key: string;
  contentType: string;
  expiresIn?: number;
}): Promise<string> {
  assertUserKey(input.userId, input.key);
  requireStorage();

  const validUntil = urlExpiry(input.expiresIn);

  const token = await issueSignedToken({
    pathname: input.key,
    operations: ["put"],
    allowedContentTypes: [input.contentType],
    maximumSizeInBytes: MAX_UPLOAD_BYTES,
    validUntil,
  });

  const { presignedUrl } = await presignUrl(token, {
    operation: "put",
    pathname: input.key,
    access: "private",
    validUntil,
    allowedContentTypes: [input.contentType],
    maximumSizeInBytes: MAX_UPLOAD_BYTES,
    addRandomSuffix: false,
    allowOverwrite: false,
  });

  return presignedUrl;
}

export async function createDownloadUrl(input: {
  userId: string;
  key: string;
  expiresIn?: number;
}): Promise<string> {
  assertUserKey(input.userId, input.key);
  requireStorage();

  const validUntil = urlExpiry(input.expiresIn);

  const token = await issueSignedToken({
    pathname: input.key,
    operations: ["get"],
    validUntil,
  });

  const { presignedUrl } = await presignUrl(token, {
    operation: "get",
    pathname: input.key,
    access: "private",
    validUntil,
  });

  return presignedUrl;
}

/**
 * Writes a server-rendered export to private storage. The key must already be
 * under the owner's prefix; callers build it with `buildUserKey`.
 */
export async function putObject(input: {
  userId: string;
  key: string;
  body: Uint8Array | Buffer;
  contentType: string;
}): Promise<void> {
  assertUserKey(input.userId, input.key);
  requireStorage();

  if (input.body.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("That file is too large for storage.");
  }

  await put(input.key, Buffer.from(input.body), {
    access: "private",
    contentType: input.contentType,
    addRandomSuffix: false,
    allowOverwrite: false,
  });
}

/** Reads a private object back for server-side validation and extraction. */
export async function readObject(key: string): Promise<Uint8Array> {
  requireStorage();

  const result = await get(key, { access: "private" });

  if (!result || result.statusCode !== 200) {
    throw new Error("That file could not be read back from storage.");
  }

  const buffer = await new Response(result.stream).arrayBuffer();

  return new Uint8Array(buffer);
}

export async function deleteObject(key: string): Promise<void> {
  requireStorage();
  await del(key);
}

/**
 * Deletes every object under the owner's prefix. Used by the account purge.
 * Returns 0 when storage is not configured, so local development still works.
 */
export async function deleteUserObjects(userId: string): Promise<number> {
  if (!isStorageConfigured) return 0;

  const prefix = `users/${userId}/`;
  let cursor: string | undefined;
  let deleted = 0;

  do {
    const page = await list({ prefix, cursor });

    if (page.blobs.length > 0) {
      await del(page.blobs.map((blob) => blob.url));
      deleted += page.blobs.length;
    }

    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  return deleted;
}
