import type { CoverLetter, TailoredResume } from "@/lib/generation/types";

import {
  contactLine,
  isTailoredResume,
  type ContactInfo,
  type ExportContent,
} from "./types";

export function renderResumeText(
  resume: TailoredResume,
  contact: ContactInfo,
): string {
  const lines: string[] = [contact.fullName.toUpperCase()];
  const line = contactLine(contact);
  if (line) lines.push(line);

  lines.push("", resume.headline.text);

  if (resume.summary) {
    lines.push("", "PROFESSIONAL SUMMARY", resume.summary.text);
  }

  for (const section of resume.sections) {
    if (!section.heading.trim() && section.items.length === 0) continue;
    lines.push("", section.heading.toUpperCase());
    for (const item of section.items) {
      lines.push(`- ${item.text}`);
    }
  }

  if (resume.skills.length > 0) {
    lines.push("", "SKILLS");
    lines.push(resume.skills.map((skill) => skill.text).join(", "));
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function renderCoverLetterText(
  letter: CoverLetter,
  contact: ContactInfo,
): string {
  const lines: string[] = [contact.fullName.toUpperCase()];
  const line = contactLine(contact);
  if (line) lines.push(line);

  lines.push("", letter.greeting);
  for (const paragraph of letter.paragraphs) {
    lines.push("", paragraph.text);
  }
  lines.push("", letter.closing);

  return `${lines.join("\n").trimEnd()}\n`;
}

/** Plain-text rendering for "Copy as text". */
export function renderDocumentText(input: {
  content: ExportContent;
  contact: ContactInfo;
}): string {
  return isTailoredResume(input.content)
    ? renderResumeText(input.content, input.contact)
    : renderCoverLetterText(input.content, input.contact);
}
