import { describe, expect, it } from "vitest";
import mammoth from "mammoth";

import {
  expectedFragments,
  extractDocxText,
  extractPdfText,
  lintDocx,
  lintPdf,
  lintPlainText,
} from "@/lib/documents/ats";
import { renderCoverLetterDocx, renderResumeDocx } from "@/lib/documents/docx";
import { buildExportFileName } from "@/lib/documents/filename";
import { renderCoverLetterPdf, renderResumePdf } from "@/lib/documents/pdf";
import { renderDocumentText } from "@/lib/documents/text";
import type { ContactInfo } from "@/lib/documents/types";
import type { CoverLetter, TailoredResume } from "@/lib/generation/types";

const CONTACT: ContactInfo = {
  fullName: "Ada Lovelace",
  email: "ada@example.test",
  phone: "+234 800 000 0000",
  location: "Lagos, Nigeria",
  links: ["https://github.com/ada"],
};

const RESUME: TailoredResume = {
  headline: { text: "Product Engineer", evidenceFactIds: ["f1"] },
  summary: {
    text: "Engineer with a track record of shipping accessible web applications.",
    evidenceFactIds: ["f1"],
  },
  sections: [
    {
      heading: "Experience",
      items: [
        {
          text: "Built the onboarding flow at Acme Corp, cutting time to first value.",
          evidenceFactIds: ["f1"],
        },
        {
          text: "Led a team of four engineers across two product areas.",
          evidenceFactIds: ["f2"],
        },
      ],
    },
    {
      heading: "Education",
      items: [
        {
          text: "BSc Computer Science, University of Lagos.",
          evidenceFactIds: ["f3"],
        },
      ],
    },
  ],
  skills: [
    { text: "TypeScript", evidenceFactIds: ["f4"] },
    { text: "React", evidenceFactIds: ["f5"] },
  ],
};

const LETTER: CoverLetter = {
  greeting: "Dear Hiring Manager,",
  paragraphs: [
    {
      text: "I am applying for the Frontend Engineer role at Acme.",
      evidenceFactIds: ["f1"],
    },
    {
      text: "At Acme Corp I built accessible interfaces used by thousands of people.",
      evidenceFactIds: ["f2"],
    },
  ],
  closing: "Sincerely,",
};

function resource(fragments: string[], headings: string[]) {
  return { fragments, headings };
}

describe("export file naming", () => {
  it("uses Firstname-Lastname-Document-Company with the right extension", () => {
    expect(
      buildExportFileName({
        fullName: "Ada Lovelace",
        kind: "cv",
        company: "Acme Corp",
        format: "docx",
      }),
    ).toBe("Ada-Lovelace-CV-Acme-Corp.docx");

    expect(
      buildExportFileName({
        fullName: "Ada Lovelace",
        kind: "cover_letter",
        company: "Acme Corp",
        format: "pdf",
      }),
    ).toBe("Ada-Lovelace-Cover-Letter-Acme-Corp.pdf");

    expect(
      buildExportFileName({
        fullName: "Ada Lovelace",
        kind: "cv",
        company: "Acme Corp",
        format: "text",
      }),
    ).toBe("Ada-Lovelace-CV-Acme-Corp.txt");
  });

  it("strips accents and punctuation and handles missing pieces", () => {
    expect(
      buildExportFileName({
        fullName: "Zoë Ångström",
        kind: "cv",
        company: "O'Reilly & Sons",
        format: "docx",
      }),
    ).toBe("Zoe-Angstrom-CV-O-Reilly-Sons.docx");

    expect(
      buildExportFileName({
        fullName: "Ada",
        kind: "cv",
        company: null,
        format: "docx",
      }),
    ).toBe("Ada-CV-Company.docx");

    expect(
      buildExportFileName({
        fullName: null,
        kind: "cover_letter",
        company: "Acme",
        format: "pdf",
      }),
    ).toBe("Candidate-Cover-Letter-Acme.pdf");
  });
});

describe("plain-text renderer", () => {
  it("renders the resume in reading order", () => {
    const text = renderDocumentText({ content: RESUME, contact: CONTACT });

    expect(text).toContain("ADA LOVELACE");
    expect(text).toContain("ada@example.test");
    expect(text).toContain("Product Engineer");
    expect(text).toContain("PROFESSIONAL SUMMARY");
    expect(text).toContain("EXPERIENCE");
    expect(text).toContain(
      "- Built the onboarding flow at Acme Corp, cutting time to first value.",
    );
    expect(text).toContain("SKILLS");
    expect(text).toContain("TypeScript, React");
    expect(text.indexOf("EXPERIENCE")).toBeLessThan(text.indexOf("EDUCATION"));
  });

  it("renders the cover letter with greeting, paragraphs, and closing", () => {
    const text = renderDocumentText({ content: LETTER, contact: CONTACT });

    expect(text).toContain("ADA LOVELACE");
    expect(text).toContain("Dear Hiring Manager,");
    expect(text).toContain(
      "At Acme Corp I built accessible interfaces used by thousands of people.",
    );
    expect(text).toContain("Sincerely,");
  });
});

describe("DOCX renderer", () => {
  it("renders a resume docx that opens as a zip and extracts cleanly", async () => {
    const bytes = await renderResumeDocx(RESUME, CONTACT);

    expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");

    const raw = await extractDocxText(new Uint8Array(bytes));
    for (const fragment of [
      "Ada Lovelace",
      "ada@example.test",
      "Product Engineer",
      "EXPERIENCE",
      "Built the onboarding flow at Acme Corp, cutting time to first value.",
      "BSc Computer Science, University of Lagos.",
      "TypeScript, React",
    ]) {
      expect(raw).toContain(fragment);
    }

    const html = await mammoth.convertToHtml({ buffer: bytes });
    expect(html.value).not.toMatch(/<table\b/i);
    expect(html.value).not.toMatch(/<img\b/i);

    const { fragments, headings } = expectedFragments({
      content: RESUME,
      contact: CONTACT,
    });
    const report = await lintDocx({
      bytes: new Uint8Array(bytes),
      fragments,
      headings,
    });

    expect(report.ok).toBe(true);
    expect(report.checks.every((check) => check.passed)).toBe(true);
  });

  it("renders a cover letter docx without tables or images", async () => {
    const bytes = await renderCoverLetterDocx(LETTER, CONTACT);
    const { fragments, headings } = expectedFragments({
      content: LETTER,
      contact: CONTACT,
    });

    const report = await lintDocx({
      bytes: new Uint8Array(bytes),
      fragments,
      headings,
    });

    expect(report.ok).toBe(true);
    expect(report.extractedText).toContain(
      "I am applying for the Frontend Engineer role at Acme.",
    );

    const html = await mammoth.convertToHtml({ buffer: bytes });
    expect(html.value).not.toMatch(/<table\b/i);
    expect(html.value).not.toMatch(/<img\b/i);
  });
});

describe("PDF renderer", () => {
  it("renders a resume PDF with selectable, extractable text", async () => {
    const bytes = await renderResumePdf(RESUME, CONTACT);

    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");

    const text = await extractPdfText(new Uint8Array(bytes));
    for (const fragment of [
      "Ada Lovelace",
      "ada@example.test",
      "Product Engineer",
      "EXPERIENCE",
      "Built the onboarding flow at Acme Corp, cutting time to first value.",
      "BSc Computer Science, University of Lagos.",
      "TypeScript, React",
    ]) {
      expect(text).toContain(fragment);
    }

    const { fragments, headings } = expectedFragments({
      content: RESUME,
      contact: CONTACT,
    });
    const report = await lintPdf({
      bytes: new Uint8Array(bytes),
      fragments,
      headings,
    });

    expect(report.ok).toBe(true);
    expect(report.checks.every((check) => check.passed)).toBe(true);
  });

  it("renders a cover letter PDF that extracts cleanly", async () => {
    const bytes = await renderCoverLetterPdf(LETTER, CONTACT);
    const { fragments, headings } = expectedFragments({
      content: LETTER,
      contact: CONTACT,
    });
    const report = await lintPdf({
      bytes: new Uint8Array(bytes),
      fragments,
      headings,
    });

    expect(report.ok).toBe(true);
    expect(report.extractedText).toContain("Dear Hiring Manager,");
    expect(report.extractedText).toContain("Sincerely,");
  });
});

describe("ATS lint failures", () => {
  it("flags missing text in DOCX and PDF", async () => {
    const docx = new Uint8Array(await renderResumeDocx(RESUME, CONTACT));
    const docxReport = await lintDocx({
      bytes: docx,
      ...resource(
        ["Ada Lovelace", "Invented a claim about Kubernetes"],
        ["Experience"],
      ),
    });
    expect(docxReport.ok).toBe(false);
    expect(
      docxReport.checks.find((check) => check.id === "text-extraction")?.passed,
    ).toBe(false);
    expect(
      docxReport.checks.find((check) => check.id === "headings")?.passed,
    ).toBe(true);

    const pdf = new Uint8Array(await renderResumePdf(RESUME, CONTACT));
    const pdfReport = await lintPdf({
      bytes: pdf,
      ...resource(["Ada Lovelace", "Invented a claim about Kubernetes"], []),
    });
    expect(pdfReport.ok).toBe(false);
    expect(
      pdfReport.checks.find((check) => check.id === "text-extraction")?.passed,
    ).toBe(false);
  });

  it("flags out-of-order fragments and missing headings", async () => {
    const text = renderDocumentText({ content: RESUME, contact: CONTACT });
    const report = lintPlainText({
      text,
      ...resource(
        ["Experience", "Product Engineer"],
        ["Experience", "Skills", "Certifications"],
      ),
    });

    expect(report.ok).toBe(false);
    expect(
      report.checks.find((check) => check.id === "reading-order")?.passed,
    ).toBe(false);
    expect(report.checks.find((check) => check.id === "headings")?.passed).toBe(
      false,
    );
  });
});
