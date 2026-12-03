import { htmlToText } from "./normalize";
import { isWorkMode, type WorkMode } from "./types";

export type ParsedJobRow = {
  line: number;
  title: string;
  company: string;
  sourceUrl: string;
  location: string | null;
  workMode: WorkMode | null;
  employmentType: string | null;
  seniority: string | null;
  sourceName: string;
  sourceTermsUrl: string | null;
  postedAt: Date | null;
  expiresAt: Date | null;
  descriptionText: string | null;
};

export type CsvError = {
  line: number;
  message: string;
};

type CsvRecord = string[];

/**
 * A small RFC 4180 reader: quoted fields, escaped quotes, commas and newlines
 * inside quotes, and CRLF or LF line endings. No dependency needed for a
 * 30-row curation file.
 */
export function readCsvRecords(text: string): CsvRecord[] {
  const input = text.replace(/^\uFEFF/, "");
  const records: CsvRecord[] = [];
  let record: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];

    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }

      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      record.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    throw new Error("The CSV has an unclosed quoted field.");
  }

  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  return records.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "_");
}

function optional(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function parseDate(
  value: string | null,
  line: number,
  column: string,
  errors: CsvError[],
): Date | null {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    errors.push({
      line,
      message: `${column} is not a valid date: "${value}". Use ISO format, for example 2026-11-20.`,
    });
    return null;
  }

  return date;
}

function parseUrl(
  value: string | null,
  line: number,
  column: string,
  errors: CsvError[],
): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("not http");
    }

    return url.toString();
  } catch {
    errors.push({
      line,
      message: `${column} must be a full http(s) address: "${value}".`,
    });
    return null;
  }
}

const REQUIRED_COLUMNS = ["title", "company", "source_url"] as const;

/**
 * Validates a curation CSV. Every rejected row is reported with its line
 * number, so a dry run is useful on its own.
 */
export function parseJobCsv(text: string): {
  rows: ParsedJobRow[];
  errors: CsvError[];
} {
  let records: CsvRecord[];

  try {
    records = readCsvRecords(text);
  } catch (error) {
    return {
      rows: [],
      errors: [
        {
          line: 0,
          message: error instanceof Error ? error.message : "Unreadable CSV.",
        },
      ],
    };
  }

  if (records.length === 0) {
    return { rows: [], errors: [{ line: 0, message: "The CSV is empty." }] };
  }

  const headers = records[0].map(headerKey);
  const errors: CsvError[] = [];

  for (const column of REQUIRED_COLUMNS) {
    if (!headers.includes(column)) {
      errors.push({
        line: 1,
        message: `Missing required column "${column}".`,
      });
    }
  }

  if (errors.length > 0) return { rows: [], errors };

  const rows: ParsedJobRow[] = [];

  for (let index = 1; index < records.length; index += 1) {
    const line = index + 1;
    const errorsBeforeRow = errors.length;
    const cells = records[index];
    const record: Record<string, string> = {};

    headers.forEach((header, column) => {
      record[header] = cells[column] ?? "";
    });

    const title = optional(record.title);
    const company = optional(record.company);
    const sourceUrl = parseUrl(
      optional(record.source_url),
      line,
      "source_url",
      errors,
    );

    if (!title) {
      errors.push({ line, message: "title is required." });
      continue;
    }

    if (!company) {
      errors.push({ line, message: "company is required." });
      continue;
    }

    if (!sourceUrl) continue;

    const rawMode = optional(record.work_mode)?.toLowerCase() ?? null;
    let workMode: WorkMode | null = null;

    if (rawMode) {
      if (!isWorkMode(rawMode)) {
        errors.push({
          line,
          message: `work_mode must be remote, hybrid, or onsite (got "${rawMode}").`,
        });
        continue;
      }
      workMode = rawMode;
    }

    const description = optional(record.description);

    const row = {
      line,
      title,
      company,
      sourceUrl,
      location: optional(record.location),
      workMode,
      employmentType: optional(record.employment_type),
      seniority: optional(record.seniority),
      sourceName: optional(record.source_name) ?? "Manual curation",
      sourceTermsUrl: parseUrl(
        optional(record.source_terms_url),
        line,
        "source_terms_url",
        errors,
      ),
      postedAt: parseDate(
        optional(record.posted_at),
        line,
        "posted_at",
        errors,
      ),
      expiresAt: parseDate(
        optional(record.expires_at),
        line,
        "expires_at",
        errors,
      ),
      descriptionText: description ? htmlToText(description) : null,
    };

    // A row with any invalid cell is reported and skipped whole, so the
    // catalog never receives a partially parsed posting.
    if (errors.length > errorsBeforeRow) continue;

    rows.push(row);
  }

  return { rows, errors };
}
