import { upsertImportedJob } from "@/lib/repositories/jobs";

import { parseJobCsv, type CsvError, type ParsedJobRow } from "./csv";
import { makeDedupeKey } from "./normalize";

/** The browser upload is a small curation file, not a bulk data feed. */
export const MAX_JOB_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_JOB_CSV_ROWS = 500;

export type JobImportPreviewRow = {
  line: number;
  title: string;
  company: string;
  location: string | null;
  workMode: ParsedJobRow["workMode"];
  sourceName: string;
  sourceUrl: string;
  postedAt: string | null;
  expiresAt: string | null;
};

export type JobImportSummary = {
  dryRun: boolean;
  validRows: number;
  uniqueRows: number;
  duplicates: number;
  created: number;
  updated: number;
  errors: CsvError[];
  preview: JobImportPreviewRow[];
};

export class JobImportValidationError extends Error {
  readonly summary: JobImportSummary;

  constructor(message: string, summary: JobImportSummary) {
    super(message);
    this.name = "JobImportValidationError";
    this.summary = summary;
  }
}

function toPreview(row: ParsedJobRow): JobImportPreviewRow {
  return {
    line: row.line,
    title: row.title,
    company: row.company,
    location: row.location,
    workMode: row.workMode,
    sourceName: row.sourceName,
    sourceUrl: row.sourceUrl,
    postedAt: row.postedAt ? row.postedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
  };
}

/**
 * Parses, validates, and (unless dry-run) imports a curation CSV.
 *
 * A CSV with any validation error is rejected as a whole so a malformed upload
 * never leaves a half-imported catalog. Duplicate rows inside the same file
 * are skipped rather than treated as an error.
 */
export async function importJobCsv(
  text: string,
  options: { dryRun?: boolean } = {},
): Promise<JobImportSummary> {
  const dryRun = options.dryRun ?? false;
  const parsed = parseJobCsv(text);

  const seen = new Set<string>();
  const unique: ParsedJobRow[] = [];
  let duplicates = 0;

  for (const row of parsed.rows) {
    const key = makeDedupeKey(row);

    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }

    seen.add(key);
    unique.push(row);
  }

  const summary: JobImportSummary = {
    dryRun,
    validRows: parsed.rows.length,
    uniqueRows: unique.length,
    duplicates,
    created: 0,
    updated: 0,
    errors: parsed.errors,
    preview: unique.slice(0, 10).map(toPreview),
  };

  if (parsed.errors.length > 0) {
    return summary;
  }

  if (unique.length > MAX_JOB_CSV_ROWS) {
    summary.errors = [
      {
        line: 0,
        message: `That file has ${unique.length} unique rows; the limit is ${MAX_JOB_CSV_ROWS}. Split it into smaller files.`,
      },
    ];
    return summary;
  }

  if (dryRun) {
    return summary;
  }

  for (const row of unique) {
    const result = await upsertImportedJob(row);

    if (result.status === "created") summary.created += 1;
    else summary.updated += 1;
  }

  return summary;
}

export function jobImportErrorSummary(summary: JobImportSummary): string {
  const firstError = summary.errors[0];

  if (!firstError) return "The CSV could not be imported.";

  return `Line ${firstError.line}: ${firstError.message}`;
}

export type { ParsedJobRow };
