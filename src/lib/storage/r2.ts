import { MAX_UPLOAD_BYTES, signedUrlTtl } from "./limits";
import type { StorageBackend } from "./types";

type S3Module = typeof import("@aws-sdk/client-s3");
type PresignerModule = typeof import("@aws-sdk/s3-request-presigner");

async function modules(): Promise<{
  s3: S3Module;
  presigner: PresignerModule;
}> {
  const [s3, presigner] = await Promise.all([
    import("@aws-sdk/client-s3"),
    import("@aws-sdk/s3-request-presigner"),
  ]);

  return { s3, presigner };
}

function bucket(): string {
  const value = process.env.R2_BUCKET?.trim();

  if (!value) {
    throw new Error("R2_BUCKET is not configured.");
  }

  return value;
}

function endpoint(): string {
  const explicit = process.env.R2_ENDPOINT?.trim();

  if (explicit) return explicit.replace(/\/$/, "");

  const accountId = process.env.R2_ACCOUNT_ID?.trim();

  if (!accountId) {
    throw new Error("R2_ACCOUNT_ID or R2_ENDPOINT is not configured.");
  }

  return `https://${accountId}.r2.cloudflarestorage.com`;
}

function credentials(): { accessKeyId: string; secretAccessKey: string } {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("R2 credentials are not configured.");
  }

  return { accessKeyId, secretAccessKey };
}

function client(s3: S3Module) {
  return new s3.S3Client({
    region: process.env.R2_REGION?.trim() || "auto",
    endpoint: endpoint(),
    forcePathStyle: true,
    credentials: credentials(),
  });
}

export const r2Backend: StorageBackend = {
  name: "r2",

  async checkHealth() {
    const { s3 } = await modules();

    await client(s3).send(
      new s3.ListObjectsV2Command({
        Bucket: bucket(),
        Prefix: "users/",
        MaxKeys: 1,
      }),
    );
  },

  async createUploadUrl(input) {
    const { s3, presigner } = await modules();
    const command = new s3.PutObjectCommand({
      Bucket: bucket(),
      Key: input.key,
      ContentType: input.contentType,
      ...(input.sizeBytes ? { ContentLength: input.sizeBytes } : {}),
    });

    return presigner.getSignedUrl(client(s3), command, {
      expiresIn: signedUrlTtl(input.expiresIn),
    });
  },

  async createDownloadUrl(input) {
    const { s3, presigner } = await modules();
    const command = new s3.GetObjectCommand({
      Bucket: bucket(),
      Key: input.key,
    });

    return presigner.getSignedUrl(client(s3), command, {
      expiresIn: signedUrlTtl(input.expiresIn),
    });
  },

  async putObject(input) {
    const { s3 } = await modules();
    const body = Buffer.from(input.body);

    if (body.byteLength > MAX_UPLOAD_BYTES) {
      throw new Error("That file is too large for storage.");
    }

    await client(s3).send(
      new s3.PutObjectCommand({
        Bucket: bucket(),
        Key: input.key,
        Body: body,
        ContentType: input.contentType,
      }),
    );
  },

  async readObject(key) {
    const { s3 } = await modules();
    const result = await client(s3).send(
      new s3.GetObjectCommand({ Bucket: bucket(), Key: key }),
    );

    const body = result.Body as
      { transformToByteArray?: () => Promise<Uint8Array> } | undefined;

    if (!body?.transformToByteArray) {
      throw new Error("That file could not be read back from storage.");
    }

    return new Uint8Array(await body.transformToByteArray());
  },

  async deleteObject(key) {
    const { s3 } = await modules();

    await client(s3).send(
      new s3.DeleteObjectCommand({ Bucket: bucket(), Key: key }),
    );
  },

  async deleteUserObjects(userId) {
    const { s3 } = await modules();
    const prefix = `users/${userId}/`;
    const targetBucket = bucket();
    const targetClient = client(s3);
    let token: string | undefined;
    let deleted = 0;

    do {
      const page = await targetClient.send(
        new s3.ListObjectsV2Command({
          Bucket: targetBucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );

      const keys = (page.Contents ?? [])
        .map((item) => item.Key)
        .filter((key): key is string => Boolean(key));

      for (let index = 0; index < keys.length; index += 1000) {
        const batch = keys.slice(index, index + 1000);

        await targetClient.send(
          new s3.DeleteObjectsCommand({
            Bucket: targetBucket,
            Delete: {
              Objects: batch.map((Key) => ({ Key })),
              Quiet: true,
            },
          }),
        );

        deleted += batch.length;
      }

      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);

    return deleted;
  },
};
