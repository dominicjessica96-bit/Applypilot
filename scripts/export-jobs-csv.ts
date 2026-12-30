import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Exports real, current roles from the public job APIs to a curation CSV that
 * can be reviewed and then loaded with `npm run db:import-jobs`.
 *
 *   npm run jobs:export-csv
 *   npm run jobs:export-csv -- --limit 50 --out data/jobs-curation.csv
 *
 * Nothing is written to the database here. Review the CSV first, then import.
 */
const args = process.argv.slice(2);

function option(name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const limit = Number(option("limit") ?? "50");
const out = option("out") ?? "data/jobs-curation.csv";

if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
  throw new Error("--limit must be a whole number between 1 and 100.");
}

function csvCell(value: string | null | undefined): string {
  const text = value ?? "";
  return `"${text.replace(/"/g, '""')}"`;
}

function iso(value: Date | null): string {
  return value ? value.toISOString() : "";
}

async function main() {
  const { collectSeedJobs } = await import("../src/lib/jobs/sources");

  console.log(`[export] fetching up to ${limit} roles from public job APIs…`);
  const { jobs, errors } = await collectSeedJobs(limit);

  for (const error of errors) {
    console.warn(`[export] source unavailable — ${error}`);
  }

  const headers = [
    "title",
    "company",
    "source_url",
    "location",
    "work_mode",
    "employment_type",
    "seniority",
    "source_name",
    "source_terms_url",
    "posted_at",
    "expires_at",
    "description",
  ];

  const lines = [headers.join(",")];

  for (const job of jobs) {
    lines.push(
      [
        csvCell(job.title),
        csvCell(job.company),
        csvCell(job.sourceUrl),
        csvCell(job.location),
        csvCell(job.workMode),
        csvCell(job.employmentType),
        csvCell(job.seniority),
        csvCell(job.sourceName),
        csvCell(job.sourceTermsUrl),
        csvCell(iso(job.postedAt)),
        csvCell(iso(job.expiresAt)),
        csvCell(job.descriptionText),
      ].join(","),
    );
  }

  const outputPath = path.resolve(process.cwd(), out);
  mkdirSync(path.dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${lines.join("\n")}\n`, "utf8");

  console.log(`[export] wrote ${jobs.length} role(s) to ${out}`);
  console.log(
    "[export] Review the postings, check links and expiry dates, then run:",
  );
  console.log(
    `[export]   npm run db:import-jobs -- --file ${out} --hosted --dry-run`,
  );
  console.log(`[export]   npm run db:import-jobs -- --file ${out} --hosted`);
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
