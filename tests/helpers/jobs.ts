import type { JobWithSource } from "@/lib/jobs/types";

const DEFAULT_TIME = new Date("2026-12-01T09:00:00.000Z");

/** A complete catalog job for tests that only care about filtering. */
export function makeJob(overrides: Partial<JobWithSource> = {}): JobWithSource {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    sourceId: null,
    sourceUrl: "https://example.test/jobs/1",
    title: "Frontend Engineer",
    company: "Acme",
    location: "Remote",
    workMode: "remote",
    employmentType: "Full-time",
    seniority: null,
    descriptionText: "Build accessible interfaces with React and TypeScript.",
    requirements: null,
    postedAt: DEFAULT_TIME,
    fetchedAt: DEFAULT_TIME,
    expiresAt: new Date("2026-12-31T09:00:00.000Z"),
    status: "active",
    contentHash: "hash",
    dedupeKey: "dedupe-1",
    createdByUserId: null,
    createdAt: DEFAULT_TIME,
    sourceName: "Example Board",
    sourceTermsUrl: "https://example.test/terms",
    ...overrides,
  };
}
