import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseCvDraft } from "@/lib/cv/draft";
import {
  CvValidationError,
  DOCX_MIME,
  MAX_CV_BYTES,
  assertSafeDocxArchive,
  detectCvMime,
  extractCvText,
  normaliseText,
} from "@/lib/cv/extract";

const fixture = readFileSync(
  path.join(process.cwd(), "tests", "fixtures", "simple-cv.docx"),
);

const bytes = new Uint8Array(fixture);

describe("CV extraction", () => {
  it("identifies a DOCX from its bytes, not its name", async () => {
    await expect(detectCvMime(bytes)).resolves.toBe(DOCX_MIME);
  });

  it("extracts readable text from a DOCX", async () => {
    const extracted = await extractCvText(bytes);

    expect(extracted.mime).toBe(DOCX_MIME);
    expect(extracted.text).toContain("CHIAMAKA DOMINIC");
    expect(extracted.text).toContain("Senior Frontend Engineer");
    expect(extracted.pageCount).toBe(1);
  });

  it("rejects a file that is not a PDF or DOCX", async () => {
    const plain = new TextEncoder().encode(
      "This is a plain text file pretending to be a CV.",
    );

    await expect(detectCvMime(plain)).rejects.toMatchObject({
      code: "unsupported_type",
    });
  });

  it("rejects a file over the 10 MB limit before parsing", async () => {
    const oversized = new Uint8Array(MAX_CV_BYTES + 1);

    await expect(extractCvText(oversized)).rejects.toMatchObject({
      code: "too_large",
    });
  });

  it("reports an unreadable PDF instead of throwing a raw parser error", async () => {
    const brokenPdf = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj\nnot a real object\n%%EOF",
    );

    try {
      await extractCvText(brokenPdf);
      throw new Error("expected the extractor to reject this file");
    } catch (error) {
      expect(error).toBeInstanceOf(CvValidationError);
      expect((error as CvValidationError).code).toBe("unreadable");
      expect((error as CvValidationError).message).toMatch(
        /could not be opened/i,
      );
    }
  });

  it("rejects a password-protected PDF with a clear code", async () => {
    const encrypted = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj\n<< /Filter /Standard >>\nendobj\ntrailer\n<< /Encrypt 2 0 R /Root 1 0 R >>\n%%EOF",
    );

    await expect(extractCvText(encrypted)).rejects.toMatchObject({
      code: "password_protected",
      message: expect.stringMatching(/password-protected/i),
    });
  });

  it("rejects a DOCX whose central directory declares a zip bomb", async () => {
    const bomb = new Uint8Array(fixture);
    const view = new DataView(bomb.buffer);
    let eocd = -1;
    for (let i = bomb.byteLength - 22; i >= 0; i -= 1) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    expect(eocd).toBeGreaterThan(0);
    const directoryOffset = view.getUint32(eocd + 16, true);
    // First central directory entry: set uncompressed size to ~2 GB.
    view.setUint32(directoryOffset + 24, 2_000_000_000, true);

    expect(() => assertSafeDocxArchive(bomb)).toThrow(CvValidationError);
    await expect(extractCvText(bomb)).rejects.toMatchObject({
      code: "unsafe_file",
    });
  });

  it("rejects an archive with too many entries", async () => {
    const fake = new Uint8Array(22 + 46);
    const view = new DataView(fake.buffer);
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(10, 600, true);
    view.setUint32(16, 22, true);

    expect(() => assertSafeDocxArchive(fake)).toThrow(
      expect.objectContaining({ code: "unsafe_file" }),
    );
  });

  it("accepts the normal DOCX fixture archive", () => {
    expect(() => assertSafeDocxArchive(bytes)).not.toThrow();
  });

  it("normalises whitespace without merging paragraphs", () => {
    expect(normaliseText("A  \r\n\r\n\r\n\r\nB\t ")).toBe("A\n\nB");
  });

  it("turns real extracted text into reviewable facts", async () => {
    const extracted = await extractCvText(bytes);
    const draft = parseCvDraft(extracted.text);

    const roles = draft.facts.filter((fact) => fact.kind === "experience");

    expect(roles).toHaveLength(2);
    expect(roles[0].title).toBe("Senior Frontend Engineer");
    expect(roles[0].organization).toBe("Paystack");
    expect(roles[0].isCurrent).toBe(true);
    expect(draft.contact.email).toBe("chiamaka@example.com");
    expect(draft.facts.every((fact) => fact.sourceQuote.length > 0)).toBe(true);
  });
});
