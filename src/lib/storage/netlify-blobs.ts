import type { Store } from "@netlify/blobs";

import type { StorageBackend } from "./types";

const STORE_NAME = "applypilot-files";
const CONSISTENCY = "strong";

/**
 * Netlify Blobs does not offer presigned PUT/GET URLs, so uploads and
 * downloads are proxied through authenticated Next.js routes. The store itself
 * stays private and is only reachable from the server runtime.
 */
async function store(): Promise<Store> {
  const { getStore } = await import("@netlify/blobs");
  const siteID = process.env.NETLIFY_SITE_ID?.trim();
  const token = process.env.NETLIFY_AUTH_TOKEN?.trim();

  return getStore({
    name: STORE_NAME,
    consistency: CONSISTENCY,
    ...(siteID && token ? { siteID, token } : {}),
  });
}

function uploadRoute(key: string): string {
  return `/api/storage/upload?key=${encodeURIComponent(key)}`;
}

function downloadRoute(key: string): string {
  return `/api/storage/download?key=${encodeURIComponent(key)}`;
}

export const netlifyBlobsBackend: StorageBackend = {
  name: "netlify-blobs",

  async checkHealth() {
    await (await store()).list({ prefix: "users/", paginate: false });
  },

  async createUploadUrl(input) {
    return uploadRoute(input.key);
  },

  async createDownloadUrl(input) {
    return downloadRoute(input.key);
  },

  async putObject(input) {
    // Netlify Blobs accepts ArrayBuffer/Blob/string, not Buffer directly.
    const bytes = new Uint8Array(input.body.byteLength);
    bytes.set(input.body);

    const result = await (
      await store()
    ).set(input.key, bytes.buffer as ArrayBuffer, {
      metadata: { contentType: input.contentType },
      onlyIfNew: true,
    });

    if (!result.modified) {
      throw new Error("That file already exists in storage.");
    }
  },

  async readObject(key) {
    const data = (await (
      await store()
    ).get(key, {
      type: "arrayBuffer",
      consistency: CONSISTENCY,
    })) as ArrayBuffer | null;

    if (!data) {
      throw new Error("That file could not be read back from storage.");
    }

    return new Uint8Array(data);
  },

  async deleteObject(key) {
    await (await store()).delete(key);
  },

  async deleteUserObjects(userId) {
    const prefix = `users/${userId}/`;
    const targetStore = await store();
    let deleted = 0;

    for await (const page of targetStore.list({ prefix, paginate: true })) {
      for (const blob of page.blobs) {
        await targetStore.delete(blob.key);
        deleted += 1;
      }
    }

    return deleted;
  },
};
