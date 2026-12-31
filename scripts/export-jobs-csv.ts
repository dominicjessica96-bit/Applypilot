import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Exports real, current roles from the public job APIs to a curation CSV that
 * can be reviewed and then loaded with `npm run db:import-jobs`.
 *
 *   npm run jobs:export-csv
 *   npm run jobs:export-csv -- --limit 50 --out data/jobs-curation.csv
 *   npm run jobs:export-csv -- --nigeria --limit 200
 *
 * Nothing is written to the database here. Review the CSV first, then import.
 */
const args = process.argv.slice(2);

function flag(name: string): boolean {
  return args.includes(`--${name}`);
}

function option(name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const limit = Number(option("limit") ?? "50");
const nigeria = flag("nigeria");
const keywords = (option("keywords") ?? "")
  .split(",")
  .map((keyword) => keyword.trim().toLowerCase())
  .filter(Boolean);
const out =
  option("out") ??
  (keywords.length > 0
    ? "data/jobs-keyword-curation.csv"
    : nigeria
      ? "data/jobs-nigeria-curation.csv"
      : "data/jobs-curation.csv");

if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
  throw new Error("--limit must be a whole number between 1 and 200.");
}

function matchesKeywords(title: string): boolean {
  const normalized = title.toLowerCase();

  return keywords.some((keyword) => {
    if (/^[a-z0-9]+$/.test(keyword) && keyword.length <= 4) {
      return new RegExp(`\\b${keyword}\\b`, "i").test(normalized);
    }

    return normalized.includes(keyword);
  });
}

function csvCell(value: string | null | undefined): string {
  const text = value ?? "";
  return `"${text.replace(/"/g, '""')}"`;
}

function iso(value: Date | null): string {
  return value ? value.toISOString() : "";
}

async function main() {
  const { collectNigeriaOpenJobs, collectSeedJobs, searchPublicJobs } =
    await import("../src/lib/jobs/sources");

  console.log(
    keywords.length > 0 && !nigeria
      ? `[export] searching public job APIs for ${keywords.length} keyword phrase(s)…`
      : nigeria
        ? `[export] fetching up to ${limit} Nigeria-eligible roles from Himalayas…`
        : `[export] fetching up to ${limit} roles from public job APIs…`,
  );

  const { jobs: scanned, errors } =
    keywords.length > 0 && !nigeria
      ? await searchPublicJobs(keywords)
      : nigeria
        ? await collectNigeriaOpenJobs(limit)
        : await collectSeedJobs(limit);

  for (const error of errors) {
    console.warn(`[export] source unavailable — ${error}`);
  }

  const matched =
    keywords.length > 0
      ? scanned.filter((job) => matchesKeywords(job.title))
      : scanned;
  const jobs = matched.slice(0, limit);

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

  if (keywords.length > 0) {
    console.log(
      `[export] matched ${matched.length} role(s) of ${scanned.length} scanned; wrote ${jobs.length} to ${out}`,
    );
  } else {
    console.log(`[export] wrote ${jobs.length} role(s) to ${out}`);
  }

  console.log(`[export] Next steps:`);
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
