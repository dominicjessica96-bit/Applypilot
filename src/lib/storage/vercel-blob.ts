import {
  del,
  get,
  issueSignedToken,
  list,
  presignUrl,
  put,
} from "@vercel/blob";

import { MAX_UPLOAD_BYTES, urlExpiry } from "./limits";
import type { StorageBackend } from "./types";

export const vercelBlobBackend: StorageBackend = {
  name: "vercel-blob",

  async checkHealth() {
    await list({ prefix: "users/", limit: 1 });
  },

  async createUploadUrl(input) {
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
  },

  async createDownloadUrl(input) {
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
  },

  async putObject(input) {
    await put(input.key, Buffer.from(input.body), {
      access: "private",
      contentType: input.contentType,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
  },

  async readObject(key) {
    const result = await get(key, { access: "private" });

    if (!result || result.statusCode !== 200) {
      throw new Error("That file could not be read back from storage.");
    }

    const buffer = await new Response(result.stream).arrayBuffer();

    return new Uint8Array(buffer);
  },

  async deleteObject(key) {
    await del(key);
  },

  async deleteUserObjects(userId) {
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
  },
};
