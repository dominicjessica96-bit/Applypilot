import { randomUUID } from "node:crypto";

import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { env, isStorageConfigured } from "@/lib/env";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super(
      "File storage is not configured. Add the R2_* environment variables to enable uploads.",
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

let cachedClient: S3Client | null = null;

function client(): S3Client {
  if (!isStorageConfigured) throw new StorageNotConfiguredError();
  if (cachedClient) return cachedClient;

  cachedClient = new S3Client({
    region: "auto",
    endpoint:
      env.R2_ENDPOINT ??
      `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID!,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
    },
  });

  return cachedClient;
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

export async function createUploadUrl(input: {
  userId: string;
  key: string;
  contentType: string;
  expiresIn?: number;
}): Promise<string> {
  assertUserKey(input.userId, input.key);

  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: input.key,
    ContentType: input.contentType,
  });

  return getSignedUrl(client(), command, {
    expiresIn: input.expiresIn ?? 300,
  });
}

export async function createDownloadUrl(input: {
  userId: string;
  key: string;
  expiresIn?: number;
}): Promise<string> {
  assertUserKey(input.userId, input.key);

  const command = new GetObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: input.key,
  });

  return getSignedUrl(client(), command, {
    expiresIn: input.expiresIn ?? 300,
  });
}

/**
 * Deletes every object under the owner's prefix. Used by the account purge.
 * Returns 0 when storage is not configured, so local development still works.
 */
export async function deleteUserObjects(userId: string): Promise<number> {
  if (!isStorageConfigured) return 0;

  const prefix = `users/${userId}/`;
  let continuationToken: string | undefined;
  let deleted = 0;

  do {
    const list = await client().send(
      new ListObjectsV2Command({
        Bucket: env.R2_BUCKET,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );

    const keys = (list.Contents ?? [])
      .map((object) => object.Key)
      .filter((key): key is string => Boolean(key));

    if (keys.length > 0) {
      await client().send(
        new DeleteObjectsCommand({
          Bucket: env.R2_BUCKET,
          Delete: { Objects: keys.map((Key) => ({ Key })) },
        }),
      );
      deleted += keys.length;
    }

    continuationToken = list.IsTruncated
      ? list.NextContinuationToken
      : undefined;
  } while (continuationToken);

  return deleted;
}
