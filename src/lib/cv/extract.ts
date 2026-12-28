import "server-only";

import { fileTypeFromBuffer } from "file-type";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";

export const MAX_CV_BYTES = 10 * 1024 * 1024;
export const MAX_CV_PAGES = 10;
export const MIN_TEXT_LENGTH = 40;

/** DOCX archive guards against zip bombs and pathological files. */
export const MAX_DOCX_ENTRIES = 512;
export const MAX_DOCX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
export const MAX_DOCX_ENTRY_BYTES = 32 * 1024 * 1024;
export const MAX_DOCX_COMPRESSION_RATIO = 200;

export const PDF_MIME = "application/pdf";
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type CvMime = typeof PDF_MIME | typeof DOCX_MIME;

export type CvFailureCode =
  | "unsupported_type"
  | "too_large"
  | "too_many_pages"
  | "password_protected"
  | "unsafe_file"
  | "no_text"
  | "unreadable";

const MESSAGES: Record<CvFailureCode, string> = {
  unsupported_type: "Upload a PDF or Word (.docx) file.",
  too_large: "That file is larger than 10 MB. Compress it and try again.",
  too_many_pages: "That CV is longer than 10 pages. Trim it and try again.",
  password_protected:
    "That PDF is password-protected. Remove the password and try again.",
  unsafe_file:
    "That file could not be processed safely. Export it again as a plain PDF or .docx.",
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

/**
 * Rejects DOCX archives that could exhaust memory or CPU before mammoth ever
 * inflates them. Reads the ZIP end-of-central-directory record and walks the
 * central directory without decompressing anything.
 */
export function assertSafeDocxArchive(bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocd = 22;
  const maxComment = 65_535;

  if (bytes.byteLength < minEocd) {
    throw new CvValidationError("unreadable");
  }

  let eocd = -1;
  const scanStart = Math.max(0, bytes.byteLength - minEocd - maxComment);

  for (let i = bytes.byteLength - minEocd; i >= scanStart; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }

  if (eocd < 0) throw new CvValidationError("unreadable");

  const entryCount = view.getUint16(eocd + 10, true);
  const directoryOffset = view.getUint32(eocd + 16, true);

  if (entryCount === 0) throw new CvValidationError("unreadable");
  if (entryCount > MAX_DOCX_ENTRIES) {
    throw new CvValidationError("unsafe_file");
  }
  if (directoryOffset >= bytes.byteLength) {
    throw new CvValidationError("unreadable");
  }

  let cursor = directoryOffset;
  let totalUncompressed = 0;

  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > bytes.byteLength) {
      throw new CvValidationError("unreadable");
    }
    if (view.getUint32(cursor, true) !== 0x02014b50) {
      throw new CvValidationError("unreadable");
    }

    const compressed = view.getUint32(cursor + 20, true);
    const uncompressed = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);

    if (uncompressed > MAX_DOCX_ENTRY_BYTES) {
      throw new CvValidationError("unsafe_file");
    }
    if (
      uncompressed > 1024 * 1024 &&
      uncompressed / Math.max(compressed, 1) > MAX_DOCX_COMPRESSION_RATIO
    ) {
      throw new CvValidationError("unsafe_file");
    }

    totalUncompressed += uncompressed;
    if (totalUncompressed > MAX_DOCX_UNCOMPRESSED_BYTES) {
      throw new CvValidationError("unsafe_file");
    }

    cursor += 46 + nameLength + extraLength + commentLength;
  }
}

function isEncryptedPdf(bytes: Uint8Array): boolean {
  // PDF encryption dictionaries carry an `/Encrypt` name in the trailer.
  const text = Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).toString("latin1");
  return /\/Encrypt\b/.test(text);
}

export async function extractCvText(bytes: Uint8Array): Promise<ExtractedCv> {
  if (bytes.byteLength === 0) throw new CvValidationError("unreadable");
  if (bytes.byteLength > MAX_CV_BYTES) throw new CvValidationError("too_large");

  const mime = await detectCvMime(bytes);

  if (mime === DOCX_MIME) {
    assertSafeDocxArchive(bytes);
  }

  if (mime === PDF_MIME && isEncryptedPdf(bytes)) {
    throw new CvValidationError("password_protected");
  }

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
