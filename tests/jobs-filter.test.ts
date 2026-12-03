import { describe, expect, it } from "vitest";

import { activeFilterCount, filterJobs, paginate } from "@/lib/jobs/filter";
import type { FeedFilters, JobPreferencesLike } from "@/lib/jobs/types";

import { makeJob } from "./helpers/jobs";

const NOW = new Date("2026-12-03T00:00:00.000Z");

function filters(
  overrides: Partial<
    Pick<FeedFilters, "q" | "mode" | "location" | "ignorePreferences">
  > = {},
): Pick<FeedFilters, "q" | "mode" | "location" | "ignorePreferences"> {
  return {
    q: "",
    mode: "all",
    location: "",
    ignorePreferences: false,
    ...overrides,
  };
}

function preferences(
  overrides: Partial<JobPreferencesLike> = {},
): JobPreferencesLike {
  return {
    titles: [],
    locations: [],
    workModes: [],
    excludedCompanies: [],
    ...overrides,
  };
}

describe("job filtering", () => {
  it("hides removed and expired postings", () => {
    const jobs = [
      makeJob({ id: "active" }),
      makeJob({ id: "expired-status", status: "expired" }),
      makeJob({
        id: "past-expiry",
        expiresAt: new Date("2026-12-02T00:00:00.000Z"),
      }),
    ];

    const matched = filterJobs(jobs, { filters: filters(), now: NOW });

    expect(matched.map((job) => job.id)).toEqual(["active"]);
  });

  it("matches a title preference inside a longer job title", () => {
    const jobs = [
      makeJob({ id: "designer", title: "Senior Product Designer" }),
      makeJob({ id: "marketer", title: "Marketing Manager" }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters(),
      preferences: preferences({ titles: ["Product Designer"] }),
      now: NOW,
    });

    expect(matched.map((job) => job.id)).toEqual(["designer"]);
  });

  it("matches every meaningful word in a multi-word title", () => {
    const jobs = [
      makeJob({ id: "frontend", title: "Senior Frontend Engineer" }),
      makeJob({ id: "backend", title: "Backend Engineer" }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters(),
      preferences: preferences({ titles: ["Frontend Engineer"] }),
      now: NOW,
    });

    expect(matched.map((job) => job.id)).toEqual(["frontend"]);
  });

  it("filters out excluded companies", () => {
    const jobs = [
      makeJob({ id: "acme", company: "Acme Ltd" }),
      makeJob({ id: "globex", company: "Globex" }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters(),
      preferences: preferences({ excludedCompanies: ["Acme"] }),
      now: NOW,
    });

    expect(matched.map((job) => job.id)).toEqual(["globex"]);
  });

  it("respects work mode preferences", () => {
    const jobs = [
      makeJob({ id: "remote", workMode: "remote" }),
      makeJob({ id: "onsite", workMode: "onsite" }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters(),
      preferences: preferences({ workModes: ["remote"] }),
      now: NOW,
    });

    expect(matched.map((job) => job.id)).toEqual(["remote"]);
  });

  it("treats worldwide roles as open to Nigeria", () => {
    const jobs = [
      makeJob({ id: "worldwide", location: "Worldwide" }),
      makeJob({ id: "nigeria", location: "Remote, Nigeria" }),
      makeJob({ id: "germany", location: "Berlin, Germany" }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters(),
      preferences: preferences({ locations: ["Nigeria"] }),
      now: NOW,
    });

    expect(matched.map((job) => job.id)).toEqual(["worldwide", "nigeria"]);
  });

  it("applies explicit search, mode, and location filters", () => {
    const jobs = [
      makeJob({
        id: "react",
        title: "React Engineer",
        workMode: "remote",
        location: "Remote, Nigeria",
        descriptionText: "Build interfaces with React.",
      }),
      makeJob({
        id: "python",
        title: "Python Engineer",
        workMode: "remote",
        location: "Remote, Nigeria",
        descriptionText: "Build services with Python.",
      }),
      makeJob({
        id: "lagos-designer",
        title: "Designer",
        workMode: "onsite",
        location: "Lagos, Nigeria",
        descriptionText: "Design in the Lagos office.",
      }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters({ q: "React", mode: "remote", location: "Nigeria" }),
      now: NOW,
    });

    expect(matched.map((job) => job.id)).toEqual(["react"]);
  });

  it("searches the description as well as the title", () => {
    const jobs = [
      makeJob({ id: "react", descriptionText: "We use TypeScript daily." }),
      makeJob({ id: "other", descriptionText: "We use Python daily." }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters({ q: "typescript" }),
      now: NOW,
    });

    expect(matched.map((job) => job.id)).toEqual(["react"]);
  });

  it("can ignore saved preferences without ignoring explicit filters", () => {
    const jobs = [
      makeJob({ id: "acme", company: "Acme" }),
      makeJob({ id: "globex", company: "Globex" }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters({ ignorePreferences: true }),
      preferences: preferences({ excludedCompanies: ["Acme"] }),
      now: NOW,
    });

    expect(matched.map((job) => job.id)).toEqual(["acme", "globex"]);
  });

  it("sorts newest postings first", () => {
    const jobs = [
      makeJob({
        id: "older",
        postedAt: new Date("2026-11-01T00:00:00.000Z"),
      }),
      makeJob({
        id: "newer",
        postedAt: new Date("2026-11-30T00:00:00.000Z"),
      }),
    ];

    const matched = filterJobs(jobs, { filters: filters(), now: NOW });

    expect(matched.map((job) => job.id)).toEqual(["newer", "older"]);
  });

  it("puts roles open to Nigeria ahead of a newer restricted role", () => {
    const jobs = [
      makeJob({
        id: "brazil",
        location: "Brazil",
        postedAt: new Date("2026-11-30T00:00:00.000Z"),
      }),
      makeJob({
        id: "worldwide",
        location: "Worldwide",
        postedAt: new Date("2026-11-01T00:00:00.000Z"),
      }),
      makeJob({
        id: "unknown",
        location: null,
        postedAt: new Date("2026-11-15T00:00:00.000Z"),
      }),
    ];

    const matched = filterJobs(jobs, { filters: filters(), now: NOW });

    expect(matched.map((job) => job.id)).toEqual([
      "worldwide",
      "unknown",
      "brazil",
    ]);
  });

  it("can keep the order established by the query", () => {
    const jobs = [
      makeJob({ id: "first", location: "Brazil" }),
      makeJob({ id: "second", location: "Worldwide" }),
    ];

    const matched = filterJobs(jobs, {
      filters: filters(),
      now: NOW,
      sort: "input",
    });

    expect(matched.map((job) => job.id)).toEqual(["first", "second"]);
  });
});

describe("pagination", () => {
  it("clamps the page and reports the total", () => {
    const items = Array.from({ length: 23 }, (_, index) => index);

    expect(paginate(items, 1, 10)).toMatchObject({
      page: 1,
      pageCount: 3,
      total: 23,
    });
    expect(paginate(items, 99, 10)).toMatchObject({ page: 3 });
    expect(paginate(items, 3, 10).items).toHaveLength(3);
    expect(paginate([], 1, 10)).toMatchObject({
      page: 1,
      pageCount: 1,
      total: 0,
    });
  });

  it("counts only active filters", () => {
    expect(activeFilterCount(filters())).toBe(0);
    expect(activeFilterCount(filters({ q: "designer", mode: "remote" }))).toBe(
      2,
    );
    expect(
      activeFilterCount(filters({ q: "  ", mode: "all", location: "Lagos" })),
    ).toBe(1);
  });
});
