import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseJobCsv, readCsvRecords } from "@/lib/jobs/csv";
import { makeDedupeKey, makePastedDedupeKey } from "@/lib/jobs/normalize";

function sampleCsv(): string {
  return readFileSync(
    path.join(process.cwd(), "tests/fixtures/jobs-sample.csv"),
    "utf8",
  );
}

describe("curation CSV", () => {
  it("parses the sample file without errors", () => {
    const parsed = parseJobCsv(sampleCsv());

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(3);

    const [designer, backend, analyst] = parsed.rows;

    expect(designer).toMatchObject({
      title: "Senior Product Designer",
      company: "Acme, Inc.",
      sourceUrl: "https://example.test/jobs/1",
      location: "Remote, Nigeria",
      workMode: "remote",
      employmentType: "Full-time",
      seniority: "Senior",
      sourceName: "Manual curation",
    });
    expect(designer.postedAt).toEqual(new Date("2026-11-20"));
    expect(designer.expiresAt).toEqual(new Date("2026-12-20"));
    expect(designer.descriptionText).toBe("Design products for teams.");

    expect(backend.title).toBe("Backend Engineer");
    expect(backend.descriptionText).toContain("Build APIs.");
    expect(backend.descriptionText).toContain("Node");

    expect(analyst).toMatchObject({
      workMode: "hybrid",
      location: "Lagos",
      employmentType: null,
      seniority: null,
    });
  });

  it("survives CRLF line endings and a byte-order mark", () => {
    const text =
      "\uFEFFtitle,company,source_url\r\nDesigner,Acme,https://example.test/1\r\n";

    const parsed = parseJobCsv(text);

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].title).toBe("Designer");
  });

  it("reads escaped quotes and newlines inside quoted fields", () => {
    const records = readCsvRecords(
      'title,description\n"Designer","A ""great"" role\nwith two lines"\n',
    );

    expect(records).toEqual([
      ["title", "description"],
      ["Designer", 'A "great" role\nwith two lines'],
    ]);
  });

  it("reports every invalid row with its line number", () => {
    const parsed = parseJobCsv(
      [
        "title,company,source_url,work_mode,posted_at",
        ",Acme,https://example.test/1,remote,2026-01-01",
        "Broken,Acme,not-a-url,remote,2026-01-01",
        "Designer,Acme,https://example.test/3,office,2026-01-01",
        "Dated,Acme,https://example.test/4,remote,not-a-date",
      ].join("\n"),
    );

    expect(parsed.rows).toEqual([]);
    expect(parsed.errors.map((error) => error.line)).toEqual([2, 3, 4, 5]);
    expect(parsed.errors[0].message).toContain("title is required");
    expect(parsed.errors[1].message).toContain("source_url");
    expect(parsed.errors[2].message).toContain("remote, hybrid, or onsite");
    expect(parsed.errors[3].message).toContain("posted_at");
  });

  it("rejects a file missing a required column", () => {
    const parsed = parseJobCsv("title,company\nDesigner,Acme\n");

    expect(parsed.rows).toEqual([]);
    expect(parsed.errors).toEqual([
      { line: 1, message: 'Missing required column "source_url".' },
    ]);
  });

  it("reports an empty file", () => {
    expect(parseJobCsv("")).toEqual({
      rows: [],
      errors: [{ line: 0, message: "The CSV is empty." }],
    });
  });
});

describe("dedupe keys", () => {
  const post = {
    company: "Acme, Inc.",
    title: "Senior Product Designer",
    sourceUrl: "https://example.test/jobs/1",
  };

  it("ignores case and punctuation", () => {
    expect(
      makeDedupeKey({
        company: "acme inc",
        title: "senior product designer",
        sourceUrl: "https://example.test/jobs/1/",
      }),
    ).toBe(
      makeDedupeKey({
        company: "ACME INC",
        title: "Senior-Product Designer",
        sourceUrl: "https://example.test/jobs/1/",
      }),
    );
  });

  it("keeps one person's paste separate from another's", () => {
    expect(makePastedDedupeKey("user-a", post)).not.toBe(
      makePastedDedupeKey("user-b", post),
    );
    expect(makePastedDedupeKey("user-a", post)).toBe(
      makePastedDedupeKey("user-a", post),
    );
  });
});
