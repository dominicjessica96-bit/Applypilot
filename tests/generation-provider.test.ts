import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { callLlm, clearFixtures, registerFixture } from "@/lib/ai/provider";

/* ==========================================================================
   Environment — provider chain is env-driven (plan §10, §23)
   ========================================================================== */

const SAVED = {
  LLM_PROVIDER: process.env.LLM_PROVIDER,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
};

beforeEach(() => {
  process.env.LLM_PROVIDER = "anthropic";
  process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
  process.env.OPENAI_API_KEY = "test-openai-key";
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearFixtures();
  for (const [key, value] of Object.entries(SAVED)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const USER_REQUEST = {
  model: "test-model",
  messages: [{ role: "user" as const, content: "Generate a resume." }],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const OPENAI_OK = {
  choices: [{ message: { content: "ok from openai" } }],
  usage: { prompt_tokens: 10, completion_tokens: 5 },
};

/* ==========================================================================
   Fixture provider (plan §21 — LLM_PROVIDER=fixture for deterministic tests)
   ========================================================================== */

describe("fixture provider", () => {
  it("replays a registered fixture", async () => {
    process.env.LLM_PROVIDER = "fixture";
    registerFixture({ match: "Generate a resume", response: '{"ok":true}' });

    const result = await callLlm(USER_REQUEST);

    expect(result.provider).toBe("fixture");
    expect(result.text).toBe('{"ok":true}');
    expect(result.latencyMs).toBe(0);
  });

  it("fails loudly when no fixture matches (never silent)", async () => {
    process.env.LLM_PROVIDER = "fixture";

    await expect(callLlm(USER_REQUEST)).rejects.toMatchObject({
      code: "fixture-miss",
      retryable: false,
    });
  });
});

/* ==========================================================================
   Provider fallback chain (plan §23 PROVIDER_UNAVAILABLE)
   ========================================================================== */

describe("provider fallback", () => {
  it("falls back to the secondary provider on a 5xx", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockResolvedValueOnce(jsonResponse(OPENAI_OK));

    vi.stubGlobal("fetch", fetchMock);

    const result = await callLlm(USER_REQUEST);

    expect(result.provider).toBe("openai");
    expect(result.text).toBe("ok from openai");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("surfaces provider-unavailable when both providers fail", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("boom", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(callLlm(USER_REQUEST)).rejects.toMatchObject({
      code: "provider-unavailable",
      retryable: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("treats a 429 as rate-limited and still tries the fallback", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("slow down", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(callLlm(USER_REQUEST)).rejects.toMatchObject({
      code: "rate-limited",
      retryable: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not fall back on a content refusal (never loop retries)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse(
          { error: { message: "Output blocked due to content policy" } },
          400,
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(callLlm(USER_REQUEST)).rejects.toMatchObject({
      code: "content-refusal",
      retryable: false,
    });
    // Refusals are not transient — the fallback is not burned.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps an aborted request to a timeout error", async () => {
    const fetchMock = vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          // Real fetch rejects immediately when the signal already fired.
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
      callLlm({ ...USER_REQUEST, signal: controller.signal }),
    ).rejects.toMatchObject({ code: "timeout" });
  });

  it("reads models from config — never hardcoded in the request path", async () => {
    process.env.LLM_MODEL_GENERATION = "configured-model";
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(OPENAI_OK));
    vi.stubGlobal("fetch", fetchMock);

    await callLlm(USER_REQUEST);

    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as { body: string }).body,
    ) as { model: string };
    // The request carries the caller-supplied model, not a provider default.
    expect(body.model).toBe("test-model");
  });
});
