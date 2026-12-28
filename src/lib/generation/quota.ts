import { rateLimit } from "@/lib/security/rate-limit";

/** Per-user hourly generation quota. Keeps one account from draining model budget. */
export const GENERATION_QUOTA = {
  limit: 20,
  windowMs: 60 * 60 * 1000,
} as const;

export type GenerationQuotaResult =
  | { ok: true; remaining: number }
  | { ok: false; remaining: 0; retryAfterSeconds: number };

export function consumeGenerationQuota(userId: string): GenerationQuotaResult {
  const result = rateLimit({
    key: `generation:${userId}`,
    limit: GENERATION_QUOTA.limit,
    windowMs: GENERATION_QUOTA.windowMs,
  });

  if (!result.ok) {
    return {
      ok: false,
      remaining: 0,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((result.resetAt - Date.now()) / 1000),
      ),
    };
  }

  return { ok: true, remaining: result.remaining };
}

export function generationQuotaMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `You have reached the hourly limit for AI drafts. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}, or write this section manually.`;
}
