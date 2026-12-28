import type {
  AnswerDraft,
  CoverLetter,
  TailoredResume,
} from "@/lib/generation/types";

export type ExportKind = "cv" | "cover_letter";
export type ExportFormat = "docx" | "pdf" | "text";
export type ExportContent = TailoredResume | CoverLetter;

/**
 * The contact header from the profile. Never invented: the email comes from
 * the signed-in account and the rest from the profile row.
 */
export type ContactInfo = {
  fullName: string;
  email: string;
  phone: string | null;
  location: string | null;
  links: string[];
};

export function isTailoredResume(
  content: ExportContent | AnswerDraft,
): content is TailoredResume {
  return "headline" in content;
}

export function isCoverLetter(
  content: ExportContent | AnswerDraft,
): content is CoverLetter {
  return "paragraphs" in content;
}

/** One line, with only the pieces the person has actually filled in. */
export function contactLine(contact: ContactInfo): string {
  return [contact.email, contact.phone, contact.location, ...contact.links]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}
