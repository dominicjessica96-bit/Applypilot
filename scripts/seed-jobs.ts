import { config } from "dotenv";

/**
 * Seeds the catalog from public job APIs (Remotive, Jobicy, Working Nomads,
 * Himalayas). Roles open to Nigeria are ranked first.
 *
 *   npm run db:seed:jobs
 *   npm run db:seed:jobs -- --dry-run
 *   npm run db:seed:jobs -- --hosted --revalidate --url https://your-app
 *
 * Descriptions are written to the private database, never to the repo.
 */
const args = process.argv.slice(2);

function flag(name: string): boolean {
  return args.includes(`--${name}`);
}

function option(name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const hosted = flag("hosted");
const dryRun = flag("dry-run");
const limit = Number(option("limit") ?? "36");

if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
  throw new Error("--limit must be a whole number between 1 and 100.");
}

config({
  path: hosted ? [".env.neon", ".env.local"] : [".env.local", ".env"],
});

if (hosted && !process.env.DATABASE_URL) {
  throw new Error(
    "--hosted needs DATABASE_URL. Add your Neon connection string to .env.neon.",
  );
}

async function main() {
  const { collectSeedJobs } = await import("../src/lib/jobs/sources");

  console.log(`[seed] fetching up to ${limit} roles from public job APIs…`);

  const { jobs, errors } = await collectSeedJobs(limit);

  for (const error of errors) {
    console.warn(`[seed] source unavailable — ${error}`);
  }

  console.log(`[seed] ${jobs.length} normalised role(s) ready.`);

  if (dryRun) {
    for (const job of jobs) {
      console.log(
        `  · ${job.title} — ${job.company} [${job.location ?? "location n/a"}] (${job.sourceName})`,
      );
    }

    console.log("[seed] dry run: nothing was written.");
    return;
  }

  const { upsertImportedJob } = await import("../src/lib/repositories/jobs");

  let created = 0;
  let updated = 0;

  for (const job of jobs) {
    const result = await upsertImportedJob(job);

    if (result.status === "created") created += 1;
    else updated += 1;
  }

  console.log(
    `[seed] imported ${jobs.length}: ${created} created, ${updated} updated.`,
  );

  if (flag("revalidate")) {
    await revalidateCatalog(option("url"));
  }
}

async function revalidateCatalog(url: string | undefined) {
  const base =
    url ??
    process.env.REVALIDATE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.BETTER_AUTH_URL;
  const secret = process.env.CRON_SECRET;

  if (!base || !secret) {
    console.warn(
      "[seed] --revalidate needs a URL and CRON_SECRET. Pass --url https://your-app or set REVALIDATE_URL.",
    );
    return;
  }

  const response = await fetch(`${base.replace(/\/$/, "")}/api/cron/jobs`, {
    headers: { authorization: `Bearer ${secret}` },
  });

  console.log(`[seed] cache revalidation: ${response.status}`);
}

main()
  .then(() => {
    // The embedded database keeps a client open, so exit explicitly once the
    // work and any revalidation request are finished.
    process.exit(process.exitCode ?? 0);
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
