import { afterEach, describe, expect, it, vi } from "vitest";

import {
  collectNigeriaOpenJobs,
  collectSeedJobs,
  searchPublicJobs,
} from "@/lib/jobs/sources";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("public job sources", () => {
  it("uses Jobicy's unified cursor API and paginates Himalayas", async () => {
    const requested: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requested.push(url);

        if (url.startsWith("https://remotive.com/")) {
          return jsonResponse({
            jobs: [
              {
                id: 1,
                title: "Remote Office Assistant",
                company_name: "Coalition",
                url: "https://remotive.com/jobs/1",
                candidate_required_location: "Worldwide",
                description: "<p>Admin support</p>",
                publication_date: "2026-12-11T20:18:13",
              },
            ],
          });
        }

        if (url.startsWith("https://jobicy.com/api/jobs")) {
          if (url.includes("cursor=cur-2")) {
            return jsonResponse({
              jobs: [
                {
                  id: 2,
                  jobTitle: "Virtual Assistant",
                  companyName: "Beta",
                  jobGeo: "Nigeria",
                  url: "https://jobicy.com/jobs/2",
                  jobDescription: "<p>Calendar support</p>",
                  pubDate: "2026-12-29T00:00:00Z",
                },
              ],
              nextCursor: null,
              hasMore: false,
            });
          }

          return jsonResponse({
            jobs: [
              {
                id: 3,
                jobTitle: "Customer Service Representative",
                companyName: "Alpha",
                jobGeo: "Anywhere",
                url: "https://jobicy.com/jobs/3",
                jobDescription: "<p>Help customers</p>",
                pubDate: "2026-12-28T00:00:00Z",
              },
            ],
            nextCursor: "cur-2",
            hasMore: true,
          });
        }

        if (url.startsWith("https://www.workingnomads.com/")) {
          return jsonResponse([]);
        }

        if (url.startsWith("https://himalayas.app/jobs/api?")) {
          return jsonResponse({
            jobs: [
              {
                title: "Executive Assistant",
                companyName: "Gamma",
                locationRestrictions: [],
                applicationLink:
                  "https://himalayas.app/companies/gamma/jobs/ea",
                description: "<p>Executive support</p>",
                pubDate: 1_798_612_407,
                guid: "gamma-ea",
              },
            ],
            nextCursor: null,
          });
        }

        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const { jobs, errors } = await collectSeedJobs(120);

    expect(errors).toEqual([]);
    expect(jobs).toHaveLength(4);
    expect(jobs.map((job) => job.title)).toEqual(
      expect.arrayContaining([
        "Remote Office Assistant",
        "Virtual Assistant",
        "Customer Service Representative",
        "Executive Assistant",
      ]),
    );

    expect(requested.some((url) => url.includes("/api/v2/remote-jobs"))).toBe(
      false,
    );
    expect(requested.some((url) => url.includes("cursor=cur-2"))).toBe(true);
    expect(
      requested.some(
        (url) =>
          url.includes("himalayas.app/jobs/api?") && url.includes("limit=20"),
      ),
    ).toBe(true);

    const himalayas = jobs.find((job) => job.sourceName === "Himalayas");
    expect(himalayas).toMatchObject({
      title: "Executive Assistant",
      company: "Gamma",
      descriptionText: "Executive support",
      sourceUrl: "https://himalayas.app/companies/gamma/jobs/ea",
    });
  });

  it("searches Jobicy tags and Nigeria-eligible Himalayas roles by keyword", async () => {
    const requested: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requested.push(url);

        if (url.startsWith("https://remotive.com/")) {
          return jsonResponse({ jobs: [] });
        }

        if (url.startsWith("https://www.workingnomads.com/")) {
          return jsonResponse([]);
        }

        if (url.startsWith("https://jobicy.com/api/jobs")) {
          if (url.includes("tag=customer+service")) {
            return jsonResponse({
              jobs: [
                {
                  id: 10,
                  jobTitle: "Customer Service Representative",
                  companyName: "Outcess",
                  jobGeo: "Nigeria",
                  url: "https://jobicy.com/jobs/10",
                  jobDescription: "<p>Inbound calls</p>",
                  pubDate: "2026-12-17T06:38:58Z",
                },
              ],
              nextCursor: null,
              hasMore: false,
            });
          }

          return jsonResponse({ jobs: [], nextCursor: null, hasMore: false });
        }

        if (url.startsWith("https://himalayas.app/jobs/api/search")) {
          if (url.includes("q=virtual+assistant") && url.includes("page=1")) {
            return jsonResponse({
              jobs: [
                {
                  title: "Virtual Assistant",
                  companyName: "Motu Novu",
                  locationRestrictions: [],
                  applicationLink:
                    "https://himalayas.app/companies/motu-novu/jobs/va",
                  description: "<p>Remote global support</p>",
                  pubDate: 1_798_610_000,
                  guid: "motu-va",
                },
              ],
              totalCount: 1,
            });
          }

          return jsonResponse({ jobs: [], totalCount: 0 });
        }

        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const { jobs, errors } = await searchPublicJobs([
      "virtual assistant",
      "customer service",
    ]);

    expect(errors).toEqual([]);
    expect(jobs.map((job) => job.title)).toEqual(
      expect.arrayContaining([
        "Virtual Assistant",
        "Customer Service Representative",
      ]),
    );

    const himalayasRequests = requested.filter((url) =>
      url.startsWith("https://himalayas.app/jobs/api/search"),
    );
    expect(himalayasRequests.length).toBeGreaterThan(0);
    expect(
      himalayasRequests.every(
        (url) =>
          url.includes("country=NG") &&
          url.includes("ai_training=hide") &&
          url.includes("sort=recent"),
      ),
    ).toBe(true);

    const jobicyRequests = requested.filter((url) =>
      url.startsWith("https://jobicy.com/api/jobs"),
    );
    expect(
      jobicyRequests.some((url) => url.includes("tag=virtual+assistant")),
    ).toBe(true);
    expect(jobicyRequests.some((url) => url.includes("order=match"))).toBe(
      true,
    );
  });

  it("collects Nigeria-eligible Himalayas roles and summarizes long location lists", async () => {
    const requested: string[] = [];
    const wideRestrictions = [
      "Nigeria",
      ...Array.from({ length: 147 }, (_, index) => `Country ${index + 1}`),
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requested.push(url);

        if (!url.startsWith("https://himalayas.app/jobs/api/search")) {
          throw new Error(`Unexpected fetch: ${url}`);
        }

        return jsonResponse({
          jobs: [
            {
              title: "Customer Support Specialist",
              companyName: "Acme",
              locationRestrictions: ["Nigeria"],
              applicationLink:
                "https://himalayas.app/companies/acme/jobs/support",
              description: "<p>Help customers</p>",
              pubDate: 1_798_671_997,
              guid: "acme-support",
            },
            {
              title: "Operations Coordinator",
              companyName: "Global Co",
              locationRestrictions: wideRestrictions,
              applicationLink:
                "https://himalayas.app/companies/global/jobs/ops",
              description: "<p>Coordinate operations</p>",
              pubDate: 1_798_671_990,
              guid: "global-ops",
            },
            {
              title: "US Only Role",
              companyName: "US Co",
              locationRestrictions: ["United States"],
              applicationLink: "https://himalayas.app/companies/us/jobs/role",
              description: "<p>Not eligible</p>",
              pubDate: 1_798_671_980,
              guid: "us-role",
            },
          ],
          totalCount: 3,
        });
      }),
    );

    const { jobs, errors } = await collectNigeriaOpenJobs(3);

    expect(errors).toEqual([]);
    expect(jobs).toHaveLength(2);
    expect(
      jobs.find((job) => job.title === "Customer Support Specialist"),
    ).toMatchObject({
      location: "Nigeria",
    });
    expect(
      jobs.find((job) => job.title === "Operations Coordinator"),
    ).toMatchObject({
      location: "Nigeria + 147 other countries",
    });
    expect(jobs.some((job) => job.title === "US Only Role")).toBe(false);
    expect(
      requested.every(
        (url) =>
          url.includes("country=NG") &&
          url.includes("ai_training=hide") &&
          url.includes("sort=recent") &&
          !url.includes("q="),
      ),
    ).toBe(true);
  });
});
