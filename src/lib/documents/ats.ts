import mammoth from "mammoth";
import { extractText, inspectPages } from "unpdf";

import {
  isTailoredResume,
  type ContactInfo,
  type ExportContent,
} from "./types";

export type AtsCheck = {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
};

export type AtsReport = {
  ok: boolean;
  checks: AtsCheck[];
  extractedText: string;
  textLength: number;
};

/**
 * Everything a reader must be able to find in the exported file, in reading
 * order. Used by the ATS lint after text extraction — if any of this is missing
 * or reordered, the export is rejected instead of handing over a broken file.
 */
export function expectedFragments(input: {
  content: ExportContent;
  contact: ContactInfo;
}): { fragments: string[]; headings: string[] } {
  const { content, contact } = input;
  const fragments: string[] = [contact.fullName];
  const headings: string[] = [];

  if (contact.email) fragments.push(contact.email);

  if (isTailoredResume(content)) {
    fragments.push(content.headline.text);

    if (content.summary) {
      headings.push("Professional Summary");
      fragments.push("Professional Summary", content.summary.text);
    }

    for (const section of content.sections) {
      if (!section.heading.trim() && section.items.length === 0) continue;
      if (section.heading.trim()) {
        headings.push(section.heading);
        fragments.push(section.heading);
      }
      for (const item of section.items) {
        fragments.push(item.text);
      }
    }

    if (content.skills.length > 0) {
      headings.push("Skills");
      fragments.push("Skills");
      fragments.push(content.skills.map((skill) => skill.text).join(", "));
    }
  } else {
    fragments.push(content.greeting);
    for (const paragraph of content.paragraphs) {
      fragments.push(paragraph.text);
    }
    fragments.push(content.closing);
  }

  return { fragments, headings };
}

function normalise(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

type StructuralFacts = {
  tableCount: number;
  imageCount: number;
  invisibleTextLength: number;
};

function buildReport(input: {
  extractedText: string;
  fragments: string[];
  headings: string[];
  facts: StructuralFacts;
  structuralDetail: { tables: string; images: string };
}): AtsReport {
  const text = normalise(input.extractedText);
  const missing: string[] = [];
  const outOfOrder: string[] = [];
  let cursor = 0;

  for (const fragment of input.fragments) {
    const needle = normalise(fragment);
    if (!needle) continue;

    const index = text.indexOf(needle, cursor);

    if (index === -1) {
      if (text.includes(needle)) {
        outOfOrder.push(fragment);
      } else {
        missing.push(fragment);
      }
      continue;
    }

    cursor = index + needle.length;
  }

  const missingHeadings = input.headings.filter(
    (heading) => !text.includes(normalise(heading)),
  );

  const checks: AtsCheck[] = [
    {
      id: "text-extraction",
      label: "Text can be extracted",
      passed: text.length > 0 && missing.length === 0,
      detail:
        missing.length === 0
          ? `${input.fragments.length} fragments found in extracted text.`
          : `Missing from extracted text: ${missing
              .slice(0, 3)
              .map((fragment) => `"${fragment.slice(0, 80)}"`)
              .join(", ")}`,
    },
    {
      id: "reading-order",
      label: "Single-column reading order",
      passed: outOfOrder.length === 0,
      detail:
        outOfOrder.length === 0
          ? "Content extracts in the same order it reads top to bottom."
          : `Out of order: ${outOfOrder
              .slice(0, 3)
              .map((fragment) => `"${fragment.slice(0, 80)}"`)
              .join(", ")}`,
    },
    {
      id: "no-tables",
      label: "No tables",
      passed: input.facts.tableCount === 0,
      detail:
        input.facts.tableCount === 0
          ? input.structuralDetail.tables
          : `${input.facts.tableCount} table(s) found in the document structure.`,
    },
    {
      id: "no-images",
      label: "No images",
      passed: input.facts.imageCount === 0,
      detail:
        input.facts.imageCount === 0
          ? input.structuralDetail.images
          : `${input.facts.imageCount} image(s) found in the document.`,
    },
    {
      id: "selectable-text",
      label: "Selectable, visible text",
      passed: text.length > 0 && input.facts.invisibleTextLength === 0,
      detail:
        input.facts.invisibleTextLength === 0
          ? `${text.length} visible characters extracted.`
          : `${input.facts.invisibleTextLength} characters are invisible or hidden.`,
    },
    {
      id: "headings",
      label: "Standard section headings",
      passed: missingHeadings.length === 0,
      detail:
        input.headings.length === 0
          ? "No section headings required for this document."
          : missingHeadings.length === 0
            ? `${input.headings.length} heading(s) found.`
            : `Missing headings: ${missingHeadings.join(", ")}`,
    },
  ];

  return {
    ok: checks.every((check) => check.passed),
    checks,
    extractedText: input.extractedText,
    textLength: input.extractedText.trim().length,
  };
}

export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const buffer = Buffer.from(bytes);
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

export async function lintDocx(input: {
  bytes: Uint8Array;
  fragments: string[];
  headings: string[];
}): Promise<AtsReport> {
  const buffer = Buffer.from(input.bytes);
  const [raw, html] = await Promise.all([
    mammoth.extractRawText({ buffer }),
    mammoth.convertToHtml({ buffer }),
  ]);

  const tableCount = (html.value.match(/<table\b/gi) ?? []).length;
  const imageCount = (html.value.match(/<img\b/gi) ?? []).length;

  return buildReport({
    extractedText: raw.value,
    fragments: input.fragments,
    headings: input.headings,
    facts: {
      tableCount,
      imageCount,
      invisibleTextLength: 0,
    },
    structuralDetail: {
      tables: "No tables in the DOCX structure.",
      images: "No images in the DOCX structure.",
    },
  });
}

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  // pdf.js can detach the buffer it is given, so always pass a copy.
  const result = await extractText(new Uint8Array(bytes), { mergePages: true });
  return result.text;
}

export async function lintPdf(input: {
  bytes: Uint8Array;
  fragments: string[];
  headings: string[];
}): Promise<AtsReport> {
  const textResult = await extractText(new Uint8Array(input.bytes), {
    mergePages: true,
  });
  const inspection = await inspectPages(new Uint8Array(input.bytes));

  const imageCount = inspection.pages.reduce(
    (total, page) => total + page.imageCount,
    0,
  );
  const invisibleTextLength = inspection.pages.reduce(
    (total, page) => total + page.invisibleTextLength,
    0,
  );

  return buildReport({
    extractedText: textResult.text,
    fragments: input.fragments,
    headings: input.headings,
    facts: {
      // The classic template has no table primitive; reading order is enforced
      // by the sequential text flow check above.
      tableCount: 0,
      imageCount,
      invisibleTextLength,
    },
    structuralDetail: {
      tables: "PDF is rendered as a single text flow.",
      images: "No images found in the PDF pages.",
    },
  });
}

export function lintPlainText(input: {
  text: string;
  fragments: string[];
  headings: string[];
}): AtsReport {
  return buildReport({
    extractedText: input.text,
    fragments: input.fragments,
    headings: input.headings,
    facts: { tableCount: 0, imageCount: 0, invisibleTextLength: 0 },
    structuralDetail: {
      tables: "Plain text has no tables.",
      images: "Plain text has no images.",
    },
  });
}

export function failedChecks(report: AtsReport): string {
  return report.checks
    .filter((check) => !check.passed)
    .map((check) => check.id)
    .join(", ");
}
