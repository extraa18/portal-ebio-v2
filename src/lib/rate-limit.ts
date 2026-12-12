import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { rateLimits } from "@/db/schema";

export interface RateLimitOptions {
  /** Logical bucket namespace, e.g. "shortener:create", "shortener:check", "sop:submit" */
  namespace: string;
  /** Privacy-safe identifier such as `ipHash` */
  identifier: string;
  /** Maximum requests allowed within the window */
  limit: number;
  /** Window duration in seconds */
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: Date;
  retryAfterSeconds: number;
}

/**
 * Serverless-safe, atomic PostgreSQL fixed-window rate limiter backed by `public.rate_limits` (DEC-006).
 * Reusable across URL shortener endpoints and Stage 3+ SOP submission forms without requiring Redis.
 */
export async function checkRateLimit(options: RateLimitOptions): Promise<RateLimitResult> {
  const { namespace, identifier, limit, windowSeconds } = options;
  const key = `${namespace}:${identifier}`;
  const db = getDb();

  const windowLiteral = `${Math.max(1, Math.floor(windowSeconds))} seconds`;

  const [row] = await db
    .insert(rateLimits)
    .values({
      key,
      count: 1,
      resetAt: sql`now() + (${windowLiteral})::interval`,
    })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.resetAt} <= now() then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${rateLimits.resetAt} <= now() then now() + (${windowLiteral})::interval else ${rateLimits.resetAt} end`,
      },
    })
    .returning({
      count: rateLimits.count,
      resetAt: rateLimits.resetAt,
    });

  const count = row?.count ?? 1;
  const resetAt = row?.resetAt ?? new Date(Date.now() + windowSeconds * 1000);
  const allowed = count <= limit;
  const remaining = Math.max(0, limit - count);
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));

  return {
    allowed,
    limit,
    remaining,
    resetAt,
    retryAfterSeconds,
  };
}
