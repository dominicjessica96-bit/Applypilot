import { existsSync, readFileSync } from "node:fs";

import { config } from "dotenv";

/**
 * Imports a curation CSV into the job catalog.
 *
 *   npm run db:import-jobs -- --file data/jobs-curation.csv
 *   npm run db:import-jobs -- --file data/jobs-curation.csv --dry-run
 *   npm run db:import-jobs -- --file data/jobs-curation.csv --hosted
 *
 * The import is idempotent: rows dedupe by company + title + source URL, so
 * re-running a file updates the existing rows instead of duplicating them.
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
const file = option("file") ?? "data/jobs-curation.csv";

config({
  path: hosted ? [".env.neon", ".env.local"] : [".env.local", ".env"],
});

if (hosted && !process.env.DATABASE_URL) {
  throw new Error(
    "--hosted needs DATABASE_URL. Add your Neon connection string to .env.neon.",
  );
}

if (!existsSync(file)) {
  throw new Error(
    `No CSV at ${file}. Pass --file <path>, or run npm run db:seed:jobs to pull from the public job APIs.`,
  );
}

async function main() {
  const { parseJobCsv } = await import("../src/lib/jobs/csv");
  const { makeDedupeKey } = await import("../src/lib/jobs/normalize");

  const parsed = parseJobCsv(readFileSync(file, "utf8"));

  console.log(
    `[jobs] ${file}: ${parsed.rows.length} valid row(s), ${parsed.errors.length} error(s)`,
  );

  for (const error of parsed.errors) {
    console.error(`[jobs] line ${error.line}: ${error.message}`);
  }

  const seen = new Map<string, number>();
  const unique: (typeof parsed.rows)[number][] = [];

  for (const row of parsed.rows) {
    const key = makeDedupeKey(row);
    const firstLine = seen.get(key);

    if (firstLine !== undefined) {
      console.warn(
        `[jobs] line ${row.line} duplicates line ${firstLine} and was skipped`,
      );
      continue;
    }

    seen.set(key, row.line);
    unique.push(row);
  }

  if (dryRun) {
    console.log(
      `[jobs] dry run: would import ${unique.length} unique job(s). Nothing was written.`,
    );

    if (parsed.errors.length > 0) process.exitCode = 1;
    return;
  }

  const { upsertImportedJob } = await import("../src/lib/repositories/jobs");

  let created = 0;
  let updated = 0;

  for (const row of unique) {
    const result = await upsertImportedJob(row);

    if (result.status === "created") created += 1;
    else updated += 1;
  }

  console.log(
    `[jobs] imported ${unique.length}: ${created} created, ${updated} updated.`,
  );

  if (flag("revalidate")) {
    await revalidateCatalog(option("url"));
  }

  if (parsed.errors.length > 0) {
    console.error(
      "[jobs] finished with validation errors; fix the rows above and run again.",
    );
    process.exitCode = 1;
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
      "[jobs] --revalidate needs a URL and CRON_SECRET. Pass --url https://your-app or set REVALIDATE_URL.",
    );
    return;
  }

  const response = await fetch(`${base.replace(/\/$/, "")}/api/cron/jobs`, {
    headers: { authorization: `Bearer ${secret}` },
  });

  console.log(`[jobs] cache revalidation: ${response.status}`);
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
