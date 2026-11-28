type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetAt: number;
};

/**
 * Small in-memory fixed-window limiter.
 *
 * This is enough for local development and a single-instance pilot. Before
 * running multiple server instances, move the same interface to Upstash Redis
 * so limits are shared (see the implementation plan, Phase 8).
 */
export function rateLimit(input: {
  key: string;
  limit: number;
  windowMs: number;
}): RateLimitResult {
  const now = Date.now();

  if (buckets.size > MAX_BUCKETS) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }

  const existing = buckets.get(input.key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + input.windowMs;
    buckets.set(input.key, { count: 1, resetAt });
    return { ok: true, remaining: input.limit - 1, resetAt };
  }

  if (existing.count >= input.limit) {
    return { ok: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;

  return {
    ok: true,
    remaining: input.limit - existing.count,
    resetAt: existing.resetAt,
  };
}

/** Test helper. Never called by product code. */
export function resetRateLimits(): void {
  buckets.clear();
}
