/** CVs and generated exports are small; anything larger is a mistake or an attack. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Signed URLs are bearer credentials, so keep their life short. */
export const MAX_URL_TTL_SECONDS = 15 * 60;

export function urlExpiry(expiresIn?: number): number {
  const seconds = Math.min(
    Math.max(expiresIn ?? MAX_URL_TTL_SECONDS, 1),
    MAX_URL_TTL_SECONDS,
  );

  return Date.now() + seconds * 1000;
}

export function signedUrlTtl(expiresIn?: number): number {
  return Math.min(
    Math.max(Math.floor(expiresIn ?? MAX_URL_TTL_SECONDS), 1),
    MAX_URL_TTL_SECONDS,
  );
}
