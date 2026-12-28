import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";

import type { CoverLetter, TailoredResume } from "@/lib/generation/types";

import { contactLine, type ContactInfo } from "./types";

/**
 * Classic ATS DOCX template.
 *
 * Deliberately boring: Arial throughout, real Word headings, plain bullet
 * paragraphs, no tables, no images, no text boxes, no headers/footers. That is
 * what keeps the text extractable in order by every ATS parser.
 */

const FONT = "Arial";
const BODY_SIZE = 22; // half-points: 11pt
const SMALL_SIZE = 19; // 9.5pt
const NAME_SIZE = 40; // 20pt
const HEADING_SIZE = 24; // 12pt

function nameParagraph(fullName: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.TITLE,
    alignment: AlignmentType.CENTER,
    spacing: { after: 60 },
    children: [
      new TextRun({ text: fullName, bold: true, size: NAME_SIZE, font: FONT }),
    ],
  });
}

function contactParagraph(contact: ContactInfo): Paragraph | null {
  const line = contactLine(contact);
  if (!line) return null;

  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 140 },
    children: [
      new TextRun({
        text: line,
        size: SMALL_SIZE,
        font: FONT,
        color: "333333",
      }),
    ],
  });
}

function headingParagraph(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 80 },
    children: [
      new TextRun({
        text: text.toUpperCase(),
        bold: true,
        size: HEADING_SIZE,
        font: FONT,
        color: "000000",
      }),
    ],
  });
}

function bodyParagraph(
  text: string,
  options?: { italic?: boolean },
): Paragraph {
  return new Paragraph({
    spacing: { after: 100, line: 276 },
    children: [
      new TextRun({
        text,
        size: BODY_SIZE,
        font: FONT,
        italics: options?.italic,
      }),
    ],
  });
}

function bulletParagraph(text: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { after: 60, line: 264 },
    children: [new TextRun({ text, size: BODY_SIZE, font: FONT })],
  });
}

function documentStyles() {
  return {
    default: {
      document: {
        run: { font: FONT, size: BODY_SIZE, color: "111111" },
        paragraph: { spacing: { line: 276 } },
      },
      title: {
        run: { font: FONT, size: NAME_SIZE, bold: true, color: "000000" },
        paragraph: { alignment: AlignmentType.CENTER, spacing: { after: 60 } },
      },
      heading2: {
        run: {
          font: FONT,
          size: HEADING_SIZE,
          bold: true,
          color: "000000",
        },
        paragraph: { spacing: { before: 220, after: 80 } },
      },
    },
  };
}

function baseChildren(contact: ContactInfo): Paragraph[] {
  const children: Paragraph[] = [nameParagraph(contact.fullName)];
  const contactLineParagraph = contactParagraph(contact);
  if (contactLineParagraph) children.push(contactLineParagraph);
  return children;
}

export function buildResumeDocx(
  resume: TailoredResume,
  contact: ContactInfo,
): Document {
  const children = baseChildren(contact);

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: resume.headline.text,
          bold: true,
          size: BODY_SIZE + 2,
          font: FONT,
        }),
      ],
    }),
  );

  if (resume.summary) {
    children.push(
      headingParagraph("Professional Summary"),
      bodyParagraph(resume.summary.text),
    );
  }

  for (const section of resume.sections) {
    if (!section.heading.trim() && section.items.length === 0) continue;
    children.push(headingParagraph(section.heading));
    for (const item of section.items) {
      children.push(bulletParagraph(item.text));
    }
  }

  if (resume.skills.length > 0) {
    children.push(
      headingParagraph("Skills"),
      bodyParagraph(resume.skills.map((skill) => skill.text).join(", ")),
    );
  }

  return new Document({
    creator: "ApplyPilot",
    title: `${contact.fullName} - Resume`,
    description: "Tailored resume generated from verified profile facts.",
    styles: documentStyles(),
    sections: [{ properties: {}, children }],
  });
}

export function buildCoverLetterDocx(
  letter: CoverLetter,
  contact: ContactInfo,
): Document {
  const children = baseChildren(contact);

  children.push(
    new Paragraph({
      spacing: { before: 160, after: 160, line: 276 },
      children: [
        new TextRun({ text: letter.greeting, size: BODY_SIZE, font: FONT }),
      ],
    }),
  );

  for (const paragraph of letter.paragraphs) {
    children.push(bodyParagraph(paragraph.text));
  }

  children.push(
    new Paragraph({
      spacing: { before: 80, after: 0, line: 276 },
      children: [
        new TextRun({ text: letter.closing, size: BODY_SIZE, font: FONT }),
      ],
    }),
    new Paragraph({
      spacing: { before: 160, after: 0 },
      children: [
        new TextRun({
          text: contact.fullName,
          size: BODY_SIZE,
          font: FONT,
          bold: true,
        }),
      ],
    }),
  );

  return new Document({
    creator: "ApplyPilot",
    title: `${contact.fullName} - Cover Letter`,
    description: "Tailored cover letter generated from verified profile facts.",
    styles: documentStyles(),
    sections: [{ properties: {}, children }],
  });
}

export async function renderResumeDocx(
  resume: TailoredResume,
  contact: ContactInfo,
): Promise<Buffer> {
  return Packer.toBuffer(buildResumeDocx(resume, contact));
}

export async function renderCoverLetterDocx(
  letter: CoverLetter,
  contact: ContactInfo,
): Promise<Buffer> {
  return Packer.toBuffer(buildCoverLetterDocx(letter, contact));
}
