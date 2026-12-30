/**
 * Netlify scheduled function that calls GET /api/cron/purge with the same
 * bearer secret Vercel Cron uses. It is intentionally inert unless
 * NETLIFY_CRONS_ENABLED=true, so a dual Vercel+Netlify deployment does not run
 * retention cleanup twice. Enable crons on only one host.
 */
export const config = {
  schedule: "0 3 * * *",
};

function siteUrl() {
  return (
    process.env.URL ??
    process.env.DEPLOY_PRIME_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    ""
  ).replace(/\/$/, "");
}

export default async function handler() {
  if (process.env.NETLIFY_CRONS_ENABLED !== "true") {
    console.log("[cron] netlify purge scheduler disabled; skipping");
    return;
  }

  const secret = process.env.CRON_SECRET;
  const baseUrl = siteUrl();

  if (!secret || !baseUrl) {
    console.error("[cron] CRON_SECRET or site URL is missing; skipping purge");
    return;
  }

  const target = `${baseUrl}/api/cron/purge`;
  const response = await fetch(target, {
    headers: { authorization: `Bearer ${secret}` },
  });

  if (!response.ok) {
    console.error(`[cron] purge failed with status ${response.status}`);
    throw new Error(`Purge cron failed with status ${response.status}`);
  }

  console.log(`[cron] purge completed with status ${response.status}`);
}
