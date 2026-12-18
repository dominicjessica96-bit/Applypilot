import { describe, expect, it } from "vitest";

import {
  extractRequirements,
  extractYears,
  factTokens,
  keywords,
  normalizeForMatch,
} from "@/lib/fit/extract";

describe("fit requirement extraction", () => {
  it("returns nothing when a description has no requirement language", () => {
    expect(extractRequirements(null)).toEqual([]);
    expect(extractRequirements(undefined)).toEqual([]);
    expect(extractRequirements("")).toEqual([]);
    expect(
      extractRequirements(
        "About us\nWe offer free lunch, health insurance and a great team.",
      ),
    ).toEqual([]);
  });

  it("pulls requirement sentences in reading order and skips fluff", () => {
    const description = [
      "About the role",
      "We are a fast-growing fintech building tools for small businesses.",
      "Requirements:",
      "3+ years of experience with React and TypeScript.",
      "Bachelor's degree in Computer Science or a related field.",
      "Fluent in English and French.",
      "Must be based in Lagos, Nigeria.",
      "Must be authorized to work in Nigeria without sponsorship.",
      "Proficient in SQL.",
      "Benefits:",
      "We offer health insurance and a generous leave allowance.",
    ].join("\n");

    const result = extractRequirements(description);

    expect(result.map((item) => item.id)).toEqual([
      "req-1",
      "req-2",
      "req-3",
      "req-4",
      "req-5",
      "req-6",
    ]);
    expect(result.map((item) => item.kind)).toEqual([
      "experience",
      "education",
      "language",
      "location",
      "authorization",
      "skill",
    ]);
    expect(result[0]).toMatchObject({
      text: "3+ years of experience with React and TypeScript.",
      years: 3,
      hard: true,
    });
    expect(result[5]).toMatchObject({
      text: "Proficient in SQL.",
      years: null,
    });
    expect(
      result.some((item) => /health insurance|fast-growing/.test(item.text)),
    ).toBe(false);
  });

  it("caps the number of extracted requirements and removes duplicates", () => {
    const lines = Array.from(
      { length: 20 },
      (_, index) => `Proficient in skill${String.fromCharCode(97 + index)}.`,
    );
    const duplicated = "Proficient in React and TypeScript.";
    const result = extractRequirements(
      [duplicated, duplicated, ...lines].join("\n"),
    );

    expect(result.length).toBeLessThanOrEqual(12);
    expect(result.filter((item) => item.text === duplicated)).toHaveLength(1);
  });

  it("reads years from common phrasings", () => {
    expect(extractYears("5+ years of experience")).toBe(5);
    expect(extractYears("2-4 years in a similar role")).toBe(2);
    expect(extractYears("At least 3 yrs with SQL")).toBe(3);
    expect(extractYears("8 years building products")).toBe(8);
    expect(extractYears("Years of experience")).toBeNull();
    expect(extractYears("0 years")).toBeNull();
    expect(extractYears("99 years")).toBeNull();
  });
});

describe("fit keyword normalization", () => {
  it("folds aliases and removes framing words", () => {
    expect(keywords("Bachelor's degree in Computer Science")).toEqual([
      "bachelor",
      "computer",
      "science",
    ]);
    expect(keywords("JavaScript and TypeScript")).toEqual(["js", "ts"]);
    expect(keywords("BSc / M.Sc / PhD")).toEqual([
      "bachelor",
      "master",
      "doctorate",
    ]);
    expect(keywords("2+ years of experience with React")).toEqual(["react"]);
  });

  it("splits dotted and symbol-heavy skill names", () => {
    expect(keywords("Node.js, React.js, C++ and C#")).toEqual([
      "node",
      "js",
      "react",
      "cpp",
      "csharp",
    ]);
    expect(normalizeForMatch("Power BI & Google Cloud")).toBe("powerbi gcp");
  });

  it("keeps fact tokens unfiltered so late words still match", () => {
    const tokens = factTokens(
      "Built internal tools and dashboards, then migrated billing to PostgreSQL and Node.js",
    );

    expect(tokens).toContain("postgresql");
    expect(tokens).toContain("node");
    expect(tokens).toContain("js");
  });
});
