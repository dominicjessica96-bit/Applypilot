export const FACT_KINDS = [
  "experience",
  "education",
  "skill",
  "project",
  "certification",
] as const;

export type FactKind = (typeof FACT_KINDS)[number];

/** The shape shared by the deterministic extractor, the AI extractor, and review. */
export type DraftFact = {
  kind: FactKind;
  title: string;
  organization: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  location: string | null;
  bullets: string[];
  skills: string[];
  sourceQuote: string;
  sourcePage: number | null;
  confidence: number;
};

export type DraftContact = {
  email: string | null;
  phone: string | null;
  links: Record<string, string>;
};

export type CvDraft = {
  facts: DraftFact[];
  contact: DraftContact;
};
