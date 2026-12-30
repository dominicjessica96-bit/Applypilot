export type StorageProviderName = "vercel-blob" | "netlify-blobs" | "r2";

function hasValue(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

export function isR2Configured(): boolean {
  return (
    hasValue("R2_BUCKET") &&
    hasValue("R2_ACCESS_KEY_ID") &&
    hasValue("R2_SECRET_ACCESS_KEY") &&
    (hasValue("R2_ACCOUNT_ID") || hasValue("R2_ENDPOINT"))
  );
}

export function isNetlifyBlobsConfigured(): boolean {
  if (hasValue("NETLIFY_BLOBS_CONTEXT")) return true;
  if (process.env.NETLIFY === "true") return true;
  return hasValue("NETLIFY_SITE_ID") && hasValue("NETLIFY_AUTH_TOKEN");
}

export function isVercelBlobConfigured(): boolean {
  return hasValue("BLOB_READ_WRITE_TOKEN");
}

function normaliseProvider(value: string): StorageProviderName | null {
  const name = value.trim().toLowerCase();

  if (name === "vercel" || name === "vercel-blob" || name === "blob") {
    return "vercel-blob";
  }

  if (name === "netlify" || name === "netlify-blobs") {
    return "netlify-blobs";
  }

  if (name === "r2" || name === "s3" || name === "s3-compatible") {
    return "r2";
  }

  return null;
}

/**
 * Chooses a storage backend from explicit configuration, then available
 * credentials. R2/S3-compatible storage is the recommended shared option when
 * the same database is served from both Vercel and Netlify.
 */
export function resolveStorageProvider(): StorageProviderName | null {
  const explicit = process.env.STORAGE_PROVIDER?.trim();

  if (explicit) {
    const chosen = normaliseProvider(explicit);

    if (chosen === "vercel-blob") {
      return isVercelBlobConfigured() ? chosen : null;
    }

    if (chosen === "netlify-blobs") {
      return isNetlifyBlobsConfigured() ? chosen : null;
    }

    if (chosen === "r2") {
      return isR2Configured() ? chosen : null;
    }

    return null;
  }

  if (isR2Configured()) return "r2";
  if (isVercelBlobConfigured()) return "vercel-blob";
  if (isNetlifyBlobsConfigured()) return "netlify-blobs";
  return null;
}

export function storageProviderLabel(): string {
  const provider = resolveStorageProvider();

  if (provider === "vercel-blob") return "Vercel Blob";
  if (provider === "netlify-blobs") return "Netlify Blobs";
  if (provider === "r2") return "S3-compatible storage";
  return "Not configured";
}
