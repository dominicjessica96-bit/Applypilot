/**
 * LLM provider abstraction.
 *
 * The plan requires: "Vercel AI SDK + Anthropic primary / OpenAI fallback,
 * structured outputs via Zod" and "`LLM_PROVIDER=fixture` replays recorded
 * inputs/outputs for deterministic tests."
 *
 * This module implements a thin, provider-portable interface over direct HTTP
 * calls (no SDK dependency) so business logic never names a provider. Every
 * call is schema-validated by the caller; the provider only transports text.
 *
 * Providers:
 *  - "anthropic" — primary (Messages API)
 *  - "openai"    — fallback (Chat Completions API)
 *  - "fixture"   — deterministic replay for tests and CI
 */

import { env } from "@/lib/env";

/* ==========================================================================
   Types
   ========================================================================== */

export type LlmProviderName = "anthropic" | "openai" | "fixture";

export type LlmMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type LlmRequest = {
  messages: LlmMessage[];
  /** Model name — supplied by config, never hardcoded in business logic. */
  model: string;
  /** 0.1–0.3 for extraction/fit, 0.4 for prose (per plan §19). */
  temperature?: number;
  /** Upper bound on generated tokens. */
  maxTokens?: number;
  /** Abort signal for the 90-second timeout (plan §23). */
  signal?: AbortSignal;
};

export type LlmResponse = {
  /** The raw text returned by the model. */
  text: string;
  /** Which provider actually served the request. */
  provider: LlmProviderName;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
};

export class LlmError extends Error {
  readonly code:
    | "provider-unavailable"
    | "rate-limited"
    | "timeout"
    | "invalid-request"
    | "content-refusal"
    | "fixture-miss";
  readonly retryable: boolean;

  constructor(
    code: LlmError["code"],
    message: string,
    options?: { retryable?: boolean; cause?: unknown },
  ) {
    super(message, options ? { cause: options.cause } : undefined);
    this.name = "LlmError";
    this.code = code;
    this.retryable =
      options?.retryable ??
      (code === "provider-unavailable" ||
        code === "rate-limited" ||
        code === "timeout");
  }
}

/* ==========================================================================
   Configuration (env-driven, no hardcoded model names in business logic)
   ========================================================================== */

function configuredProvider(): LlmProviderName {
  const raw = process.env.LLM_PROVIDER?.toLowerCase();
  if (raw === "anthropic" || raw === "openai" || raw === "fixture") {
    return raw;
  }
  // Default: fixture in test, anthropic elsewhere when a key exists.
  if (env.isTest) return "fixture";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "fixture";
}

function modelFor(purpose: "generation" | "extraction" | "fast"): string {
  const envName =
    purpose === "generation"
      ? "LLM_MODEL_GENERATION"
      : purpose === "extraction"
        ? "LLM_MODEL_EXTRACTION"
        : "LLM_MODEL_FAST";
  const fallback =
    purpose === "generation"
      ? "claude-sonnet-4-5"
      : purpose === "extraction"
        ? "claude-haiku-4-5"
        : "gpt-4o-mini";
  return process.env[envName] ?? fallback;
}

export const llmConfig = {
  get provider(): LlmProviderName {
    return configuredProvider();
  },
  modelFor,
  /** Primary then fallback — tried once each (plan §23 PROVIDER_UNAVAILABLE). */
  get chain(): LlmProviderName[] {
    const primary = configuredProvider();
    if (primary === "fixture") return ["fixture"];
    const fallback: LlmProviderName =
      primary === "anthropic" ? "openai" : "anthropic";
    return [primary, fallback];
  },
  get anthropicKey(): string | undefined {
    return process.env.ANTHROPIC_API_KEY;
  },
  get openaiKey(): string | undefined {
    return process.env.OPENAI_API_KEY;
  },
};

/* ==========================================================================
   Provider implementations
   ========================================================================== */

type ProviderCall = (request: LlmRequest) => Promise<LlmResponse>;

async function callAnthropic(request: LlmRequest): Promise<LlmResponse> {
  const apiKey = llmConfig.anthropicKey;
  if (!apiKey) {
    throw new LlmError("invalid-request", "ANTHROPIC_API_KEY is not set.");
  }

  const system = request.messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const messages = request.messages.filter((m) => m.role !== "system");

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.maxTokens ?? 4096,
        temperature: request.temperature ?? 0.2,
        ...(system ? { system } : {}),
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      }),
      signal: request.signal,
    });
  } catch (cause) {
    if (request.signal?.aborted) {
      throw new LlmError("timeout", "The model request timed out.", { cause });
    }
    throw new LlmError("provider-unavailable", "Anthropic is unreachable.", {
      cause,
    });
  }

  if (response.status === 429) {
    throw new LlmError("rate-limited", "Anthropic rate limited the request.");
  }
  if (response.status >= 500) {
    throw new LlmError(
      "provider-unavailable",
      `Anthropic returned ${response.status}.`,
    );
  }
  if (!response.ok) {
    const refusal =
      response.status === 400 ||
      response.status === 403 ||
      (await isRefusal(response));
    if (refusal) {
      throw new LlmError(
        "content-refusal",
        "The provider refused the request.",
        { retryable: false },
      );
    }
    throw new LlmError(
      "invalid-request",
      `Anthropic returned ${response.status}.`,
      { retryable: false },
    );
  }

  const data = (await response.json()) as {
    content?: Array<{ type: string; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  const text = (data.content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("");

  return {
    text,
    provider: "anthropic",
    model: request.model,
    inputTokens: data.usage?.input_tokens ?? 0,
    outputTokens: data.usage?.output_tokens ?? 0,
    latencyMs: Date.now() - started,
  };
}

async function callOpenAI(request: LlmRequest): Promise<LlmResponse> {
  const apiKey = llmConfig.openaiKey;
  if (!apiKey) {
    throw new LlmError("invalid-request", "OPENAI_API_KEY is not set.");
  }

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.maxTokens ?? 4096,
        temperature: request.temperature ?? 0.2,
        messages: request.messages,
      }),
      signal: request.signal,
    });
  } catch (cause) {
    if (request.signal?.aborted) {
      throw new LlmError("timeout", "The model request timed out.", { cause });
    }
    throw new LlmError("provider-unavailable", "OpenAI is unreachable.", {
      cause,
    });
  }

  if (response.status === 429) {
    throw new LlmError("rate-limited", "OpenAI rate limited the request.");
  }
  if (response.status >= 500) {
    throw new LlmError(
      "provider-unavailable",
      `OpenAI returned ${response.status}.`,
    );
  }
  if (!response.ok) {
    const refusal =
      response.status === 400 ||
      response.status === 403 ||
      (await isRefusal(response));
    if (refusal) {
      throw new LlmError(
        "content-refusal",
        "The provider refused the request.",
        {
          retryable: false,
        },
      );
    }
    throw new LlmError(
      "invalid-request",
      `OpenAI returned ${response.status}.`,
      {
        retryable: false,
      },
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  return {
    text: data.choices?.[0]?.message?.content ?? "",
    provider: "openai",
    model: request.model,
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
    latencyMs: Date.now() - started,
  };
}

async function isRefusal(response: Response): Promise<boolean> {
  try {
    const clone = response.clone();
    const body = (await clone.json()) as { error?: { message?: string } };
    const message = body.error?.message?.toLowerCase() ?? "";
    return (
      message.includes("content policy") ||
      message.includes("refus") ||
      message.includes("safety")
    );
  } catch {
    return false;
  }
}

/* ==========================================================================
   Fixture provider — deterministic replay for tests and CI
   ========================================================================== */

export type FixtureEntry = {
  /** Substring matched against the concatenated user message content. */
  match: string;
  /** The exact text the fixture returns. */
  response: string;
};

const fixtureRegistry: FixtureEntry[] = [];
let lastFixturePrompt = "";

/** Register a fixture reply. Tests call this in beforeEach/afterEach. */
export function registerFixture(entry: FixtureEntry): void {
  fixtureRegistry.push(entry);
}

/** Remove all fixtures (test cleanup). */
export function clearFixtures(): void {
  fixtureRegistry.length = 0;
  lastFixturePrompt = "";
}

/** The user content of the most recent fixture request (test assertions). */
export function getLastFixturePrompt(): string {
  return lastFixturePrompt;
}

async function callFixture(request: LlmRequest): Promise<LlmResponse> {
  const userContent = request.messages
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join("\n");

  lastFixturePrompt = userContent;

  const entry = fixtureRegistry.find((f) => userContent.includes(f.match));

  if (!entry) {
    throw new LlmError(
      "fixture-miss",
      `No fixture registered for request containing: ${userContent.slice(0, 120)}…`,
      { retryable: false },
    );
  }

  return {
    text: entry.response,
    provider: "fixture",
    model: "fixture",
    inputTokens: 0,
    outputTokens: 0,
    latencyMs: 0,
  };
}

/* ==========================================================================
   Public API
   ========================================================================== */

const PROVIDERS: Record<LlmProviderName, ProviderCall> = {
  anthropic: callAnthropic,
  openai: callOpenAI,
  fixture: callFixture,
};

/**
 * Call the configured provider, falling back to the secondary provider once
 * on a retryable failure (plan §23 PROVIDER_UNAVAILABLE).
 */
export async function callLlm(request: LlmRequest): Promise<LlmResponse> {
  const chain = llmConfig.chain;
  let lastError: LlmError | null = null;

  for (const provider of chain) {
    try {
      return await PROVIDERS[provider](request);
    } catch (error) {
      const llmError =
        error instanceof LlmError
          ? error
          : new LlmError("provider-unavailable", String(error), {
              cause: error,
            });
      lastError = llmError;

      // Non-retryable errors (refusal, invalid request) do not fall back.
      if (!llmError.retryable) throw llmError;
    }
  }

  throw (
    lastError ??
    new LlmError("provider-unavailable", "No LLM provider available.")
  );
}
