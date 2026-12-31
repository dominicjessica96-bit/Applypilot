import { randomUUID } from "node:crypto";

import { MAX_UPLOAD_BYTES } from "./limits";
import { netlifyBlobsBackend } from "./netlify-blobs";
import { resolveStorageProvider } from "./provider";
import { r2Backend } from "./r2";
import type { StorageBackend } from "./types";
import { vercelBlobBackend } from "./vercel-blob";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super(
      "File storage is not configured. Configure Vercel Blob, Netlify Blobs, or S3-compatible storage to enable uploads.",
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

function resolveBackend(): StorageBackend | null {
  const provider = resolveStorageProvider();

  if (provider === "vercel-blob") return vercelBlobBackend;
  if (provider === "netlify-blobs") return netlifyBlobsBackend;
  if (provider === "r2") return r2Backend;
  return null;
}

function requireStorage(): StorageBackend {
  const backend = resolveBackend();

  if (!backend) throw new StorageNotConfiguredError();

  return backend;
}

export function storageStatus(): "configured" | "not_configured" {
  return resolveBackend() ? "configured" : "not_configured";
}

/** Performs a read-only provider request so `/api/health` can verify reachability. */
export async function checkStorageHealth(): Promise<void> {
  await requireStorage().checkHealth();
}

/**
 * Every object lives under the owner's prefix. The prefix is the only
 * authorization boundary for storage, so it is checked again before signing
 * or proxying.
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

/**
 * Creates the browser upload target. Vercel Blob and S3-compatible storage
 * return short-lived presigned PUT URLs; Netlify Blobs returns an authenticated
 * same-origin route because it has no presigning support.
 */
export async function createUploadUrl(input: {
  userId: string;
  key: string;
  contentType: string;
  expiresIn?: number;
  sizeBytes?: number;
}): Promise<string> {
  assertUserKey(input.userId, input.key);
  const backend = requireStorage();

  return backend.createUploadUrl({
    key: input.key,
    contentType: input.contentType,
    expiresIn: input.expiresIn,
    sizeBytes: input.sizeBytes,
  });
}

export async function createDownloadUrl(input: {
  userId: string;
  key: string;
  expiresIn?: number;
}): Promise<string> {
  assertUserKey(input.userId, input.key);
  const backend = requireStorage();

  return backend.createDownloadUrl({
    key: input.key,
    expiresIn: input.expiresIn,
  });
}

/**
 * Writes a server-rendered export (or a proxied upload) to private storage.
 * The key must already be under the owner's prefix; callers build it with
 * `buildUserKey`.
 */
export async function putObject(input: {
  userId: string;
  key: string;
  body: Uint8Array | Buffer;
  contentType: string;
}): Promise<void> {
  assertUserKey(input.userId, input.key);

  if (input.body.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("That file is too large for storage.");
  }

  const backend = requireStorage();

  await backend.putObject({
    key: input.key,
    body: input.body,
    contentType: input.contentType,
  });
}

/** Reads a private object back for server-side validation and extraction. */
export async function readObject(key: string): Promise<Uint8Array> {
  return requireStorage().readObject(key);
}

export async function deleteObject(key: string): Promise<void> {
  await requireStorage().deleteObject(key);
}

/**
 * Deletes every object under the owner's prefix. Used by the account purge.
 * Returns 0 when storage is not configured, so local development still works.
 */
export async function deleteUserObjects(userId: string): Promise<number> {
  const backend = resolveBackend();

  if (!backend) return 0;

  return backend.deleteUserObjects(userId);
}
