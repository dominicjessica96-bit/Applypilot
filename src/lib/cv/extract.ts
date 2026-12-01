import "server-only";

import { fileTypeFromBuffer } from "file-type";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";

export const MAX_CV_BYTES = 10 * 1024 * 1024;
export const MAX_CV_PAGES = 10;
export const MIN_TEXT_LENGTH = 40;

export const PDF_MIME = "application/pdf";
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type CvMime = typeof PDF_MIME | typeof DOCX_MIME;

export type CvFailureCode =
  | "unsupported_type"
  | "too_large"
  | "too_many_pages"
  | "no_text"
  | "unreadable";

const MESSAGES: Record<CvFailureCode, string> = {
  unsupported_type: "Upload a PDF or Word (.docx) file.",
  too_large: "That file is larger than 10 MB. Compress it and try again.",
  too_many_pages: "That CV is longer than 10 pages. Trim it and try again.",
  no_text:
    "We could not read any text. Scanned or image-only files need a text-based PDF — or you can type your details manually.",
  unreadable:
    "That file could not be opened. Try exporting it again as PDF or .docx.",
};

export class CvValidationError extends Error {
  readonly code: CvFailureCode;

  constructor(code: CvFailureCode) {
    super(MESSAGES[code]);
    this.name = "CvValidationError";
    this.code = code;
  }
}

export type ExtractedCv = {
  text: string;
  pageCount: number;
  mime: CvMime;
};

/** Magic bytes decide the type; the browser's Content-Type is only a hint. */
export async function detectCvMime(bytes: Uint8Array): Promise<CvMime> {
  const detected = await fileTypeFromBuffer(bytes);

  if (detected?.mime === PDF_MIME) return PDF_MIME;
  if (detected?.mime === DOCX_MIME) return DOCX_MIME;

  throw new CvValidationError("unsupported_type");
}

export function normaliseText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/\u00a0/g, " "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractCvText(bytes: Uint8Array): Promise<ExtractedCv> {
  if (bytes.byteLength === 0) throw new CvValidationError("unreadable");
  if (bytes.byteLength > MAX_CV_BYTES) throw new CvValidationError("too_large");

  const mime = await detectCvMime(bytes);

  try {
    if (mime === PDF_MIME) {
      const pdf = await getDocumentProxy(bytes);

      if (pdf.numPages > MAX_CV_PAGES) {
        throw new CvValidationError("too_many_pages");
      }

      const { text } = await extractText(pdf, { mergePages: false });
      const pages = Array.isArray(text) ? text : [text];
      const merged = normaliseText(pages.join("\n\n"));

      if (merged.length < MIN_TEXT_LENGTH) {
        throw new CvValidationError("no_text");
      }

      return { text: merged, pageCount: pdf.numPages, mime };
    }

    const { value } = await mammoth.extractRawText({
      buffer: Buffer.from(bytes),
    });
    const text = normaliseText(value);

    if (text.length < MIN_TEXT_LENGTH) {
      throw new CvValidationError("no_text");
    }

    return { text, pageCount: 1, mime };
  } catch (error) {
    if (error instanceof CvValidationError) throw error;
    throw new CvValidationError("unreadable");
  }
}
