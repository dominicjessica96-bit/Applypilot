import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FitAnalysisResult } from "@/lib/fit/types";
import type { GroundingFact } from "@/lib/generation/grounding";
import {
  GENERATION_QUOTA,
  consumeGenerationQuota,
  generationQuotaMessage,
} from "@/lib/generation/quota";
import { generateResume } from "@/lib/generation/service";
import { resetRateLimits } from "@/lib/security/rate-limit";

const SAVED = {
  LLM_PROVIDER: process.env.LLM_PROVIDER,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
};

const FACT: GroundingFact = {
  id: "fact-1",
  kind: "experience",
  title: "Software Engineer",
  organization: "Acme Corp",
  startDate: "2020-01",
  endDate: "2023-06",
  isCurrent: false,
  location: "Lagos",
  description: "Built accessible web apps.",
  bullets: ["Shipped a design system."],
  skills: ["TypeScript"],
  sourceQuote: "Software Engineer at Acme Corp 2020-2023.",
};

const ANALYSIS = {
  criteria: [],
  blockers: [],
  summary: {
    supported: 0,
    partial: 0,
    notEligible: 0,
    notEvidenced: 0,
    total: 0,
  },
  analyzerVersion: "test",
  computedAt: new Date().toISOString(),
} as unknown as FitAnalysisResult;

const CONTEXT = {
  jobTitle: "Frontend Engineer",
  jobDescription: "TypeScript React role at a product company.",
  facts: [FACT],
  analysis: ANALYSIS,
  candidateName: "Ada Lovelace",
};

beforeEach(() => {
  resetRateLimits();
  process.env.LLM_PROVIDER = "anthropic";
  process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
  process.env.OPENAI_API_KEY = "test-openai-key";
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetRateLimits();
  for (const [key, value] of Object.entries(SAVED)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("generation quota", () => {
  it("allows the configured number of drafts then reports when to retry", () => {
    for (let i = 0; i < GENERATION_QUOTA.limit; i += 1) {
      expect(consumeGenerationQuota("user-1").ok).toBe(true);
    }

    const over = consumeGenerationQuota("user-1");
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.remaining).toBe(0);
      expect(over.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  it("keys quotas per user", () => {
    for (let i = 0; i < GENERATION_QUOTA.limit; i += 1) {
      consumeGenerationQuota("user-a");
    }

    expect(consumeGenerationQuota("user-a").ok).toBe(false);
    expect(consumeGenerationQuota("user-b").ok).toBe(true);
  });

  it("turns the retry window into readable minutes", () => {
    expect(generationQuotaMessage(30)).toContain("about 1 minute");
    expect(generationQuotaMessage(600)).toContain("about 10 minutes");
  });
});

describe("generation failure injection", () => {
  it("surfaces a provider outage as a retryable LlmError", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("upstream down", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateResume(CONTEXT)).rejects.toMatchObject({
      code: "provider-unavailable",
      retryable: true,
    });
    // Primary and fallback were both attempted once.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maps an aborted 90-second budget to a timeout error", async () => {
    const fetchMock = vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    controller.abort();

    await expect(
      generateResume({ ...CONTEXT, signal: controller.signal }),
    ).rejects.toMatchObject({ code: "timeout" });
  });

  it("does not treat a content refusal as a retryable outage", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { message: "Output blocked due to content policy" },
        }),
        { status: 400, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateResume(CONTEXT)).rejects.toMatchObject({
      code: "content-refusal",
      retryable: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
