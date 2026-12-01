import { describe, expect, it } from "vitest";

import { parseCvDraft } from "@/lib/cv/draft";

const SAMPLE = `CHIAMAKA DOMINIC
Lagos, Nigeria
chiamaka@example.com | +234 801 234 5678
https://linkedin.com/in/chiamaka
https://github.com/chiamaka

SUMMARY
Product-minded frontend engineer with five years building fintech products.

EXPERIENCE
Senior Frontend Engineer | Paystack | Jan 2022 - Present
- Led the rebuild of the merchant dashboard, cutting load time by 40%.
- Mentored four engineers.

Frontend Engineer | Andela | Mar 2019 - Dec 2021
- Shipped a design system used by twelve teams.

EDUCATION
BSc Computer Science — University of Lagos — 2015 - 2019

SKILLS
TypeScript, React, Next.js, PostgreSQL, Accessibility

CERTIFICATIONS
AWS Certified Cloud Practitioner`;

describe("deterministic CV draft", () => {
  const draft = parseCvDraft(SAMPLE);

  it("finds both roles with dates and organisation", () => {
    const roles = draft.facts.filter((fact) => fact.kind === "experience");

    expect(roles).toHaveLength(2);
    expect(roles[0].title).toBe("Senior Frontend Engineer");
    expect(roles[0].organization).toBe("Paystack");
    expect(roles[0].startDate).toBe("Jan 2022");
    expect(roles[0].isCurrent).toBe(true);
    expect(roles[0].bullets).toHaveLength(2);
    expect(roles[1].title).toBe("Frontend Engineer");
    expect(roles[1].organization).toBe("Andela");
    expect(roles[1].endDate).toBe("Dec 2021");
  });

  it("finds education, skills, and certifications", () => {
    const education = draft.facts.find((fact) => fact.kind === "education");
    const skills = draft.facts.filter((fact) => fact.kind === "skill");
    const certs = draft.facts.filter((fact) => fact.kind === "certification");

    expect(education?.title).toBe("BSc Computer Science");
    expect(education?.organization).toBe("University of Lagos");
    expect(skills.map((fact) => fact.title)).toContain("TypeScript");
    expect(skills).toHaveLength(5);
    expect(certs[0].title).toBe("AWS Certified Cloud Practitioner");
  });

  it("keeps a source quote for every fact", () => {
    for (const fact of draft.facts) {
      expect(fact.sourceQuote.length).toBeGreaterThan(0);
      expect(fact.confidence).toBeGreaterThan(0);
      expect(fact.confidence).toBeLessThanOrEqual(0.9);
    }
  });

  it("extracts contact details", () => {
    expect(draft.contact.email).toBe("chiamaka@example.com");
    expect(draft.contact.phone).toMatch(/801/);
    expect(draft.contact.links.linkedin).toContain("linkedin.com/in/chiamaka");
    expect(draft.contact.links.github).toContain("github.com/chiamaka");
  });

  it("returns an empty draft instead of throwing on unusable text", () => {
    const draft = parseCvDraft("hello");

    expect(draft.facts).toEqual([]);
    expect(draft.contact.email).toBeNull();
  });
});
