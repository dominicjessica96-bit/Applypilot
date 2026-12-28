import type { ExportFormat, ExportKind } from "./types";

function cleanSegment(value: string, fallback: string): string {
  const ascii = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  return ascii || fallback;
}

/**
 * `Firstname-Lastname-CV-Company.docx` (plan §35). Falls back cleanly when the
 * profile has no name or the job has no company so exports never fail on a
 * filename.
 */
export function buildExportFileName(input: {
  fullName: string | null | undefined;
  kind: ExportKind;
  company: string | null | undefined;
  format: ExportFormat;
}): string {
  const parts = (input.fullName ?? "").trim().split(/\s+/).filter(Boolean);
  const first = cleanSegment(parts[0] ?? "", "Candidate");
  const last =
    parts.length > 1 ? cleanSegment(parts[parts.length - 1] ?? "", "") : "";
  const name = last ? `${first}-${last}` : first;
  const document = input.kind === "cv" ? "CV" : "Cover-Letter";
  const company = cleanSegment(input.company ?? "", "Company");
  const extension =
    input.format === "docx" ? "docx" : input.format === "pdf" ? "pdf" : "txt";

  return `${name}-${document}-${company}.${extension}`;
}
