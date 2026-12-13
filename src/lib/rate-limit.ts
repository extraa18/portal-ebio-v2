import { and, eq, gt, inArray, sql } from "drizzle-orm";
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
  count: number;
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
    count,
    limit,
    remaining,
    resetAt,
    retryAfterSeconds,
  };
}

/**
 * Non-incrementing rate-limit check for failed-attempt lockouts (e.g., D2 5-attempt return lockout).
 * Returns `allowed: false` while an active window has reached or exceeded `limit`.
 */
export async function getRateLimitStatus(options: RateLimitOptions): Promise<RateLimitResult> {
  const { namespace, identifier, limit, windowSeconds } = options;
  const key = `${namespace}:${identifier}`;
  const db = getDb();

  const [row] = await db
    .select({
      count: rateLimits.count,
      resetAt: rateLimits.resetAt,
    })
    .from(rateLimits)
    .where(and(eq(rateLimits.key, key), gt(rateLimits.resetAt, sql`now()`)))
    .limit(1);

  if (!row) {
    return {
      allowed: true,
      count: 0,
      limit,
      remaining: limit,
      resetAt: new Date(Date.now() + windowSeconds * 1000),
      retryAfterSeconds: 0,
    };
  }

  const allowed = row.count < limit;
  const remaining = Math.max(0, limit - row.count);
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((row.resetAt.getTime() - Date.now()) / 1000));

  return {
    allowed,
    count: row.count,
    limit,
    remaining,
    resetAt: row.resetAt,
    retryAfterSeconds,
  };
}

/**
 * Fetches multiple non-incrementing rate-limit statuses in a single SQL `IN (...)` query
 * to halve roundtrips and avoid connection-pool fan-out under burst traffic (e.g. `/lacak/*` proxy).
 */
export async function getRateLimitStatuses(
  items: readonly RateLimitOptions[],
): Promise<RateLimitResult[]> {
  if (items.length === 0) return [];
  const keys = items.map((item) => `${item.namespace}:${item.identifier}`);
  const db = getDb();

  const rows = await db
    .select({
      key: rateLimits.key,
      count: rateLimits.count,
      resetAt: rateLimits.resetAt,
    })
    .from(rateLimits)
    .where(and(inArray(rateLimits.key, keys), gt(rateLimits.resetAt, sql`now()`)));

  const rowByKey = new Map(rows.map((r) => [r.key, r]));
  const nowMs = Date.now();

  return items.map((item, idx) => {
    const row = rowByKey.get(keys[idx]!);
    if (!row) {
      return {
        allowed: true,
        count: 0,
        limit: item.limit,
        remaining: item.limit,
        resetAt: new Date(nowMs + item.windowSeconds * 1000),
        retryAfterSeconds: 0,
      };
    }

    const allowed = row.count < item.limit;
    const remaining = Math.max(0, item.limit - row.count);
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil((row.resetAt.getTime() - nowMs) / 1000));

    return {
      allowed,
      count: row.count,
      limit: item.limit,
      remaining,
      resetAt: row.resetAt,
      retryAfterSeconds,
    };
  });
}

export type GlobalHourlyQuotaKind = "tickets" | "uploads" | "shortener";

const GLOBAL_HOURLY_QUOTA_CONFIG: Record<
  GlobalHourlyQuotaKind,
  { namespace: string; envKey: string; defaultLimit: number; friendlyMessage: string }
> = {
  tickets: {
    namespace: "global:tickets:hour",
    envKey: "GLOBAL_TICKETS_PER_HOUR_LIMIT",
    defaultLimit: 120,
    friendlyMessage:
      "Antrean pengajuan portal sedang padat. Silakan coba lagi nanti dalam beberapa menit.",
  },
  uploads: {
    namespace: "global:uploads:hour",
    envKey: "GLOBAL_UPLOADS_PER_HOUR_LIMIT",
    defaultLimit: 60,
    friendlyMessage:
      "Layanan unggah bukti pengembalian sedang padat. Silakan coba lagi nanti dalam beberapa menit.",
  },
  shortener: {
    namespace: "global:shortener:hour",
    envKey: "GLOBAL_SHORTENER_PER_HOUR_LIMIT",
    defaultLimit: 120,
    friendlyMessage:
      "Layanan pemendek tautan sedang padat. Silakan coba lagi nanti dalam beberapa menit.",
  },
};

function parsePositiveIntEnv(envKey: string, fallback: number): number {
  const raw = process.env[envKey]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const GLOBAL_QUOTA_WARNING_RATIO = 0.7;

export interface GlobalHourlyQuotaResult extends RateLimitResult {
  message: string;
  warningThresholdReached: boolean;
  usagePercent: number;
}

/**
 * Enforces a portal-wide global hourly quota across ALL visitor IPs (F-16) so distributed
 * multi-IP floods cannot exhaust Supabase/Storage/Telegram quotas.
 * MUST be invoked AFTER per-IP rate limiting so single-IP abuse cannot burn the global counter.
 */
export async function checkGlobalHourlyQuota(
  kind: GlobalHourlyQuotaKind,
): Promise<GlobalHourlyQuotaResult> {
  const cfg = GLOBAL_HOURLY_QUOTA_CONFIG[kind];
  const limit = parsePositiveIntEnv(cfg.envKey, cfg.defaultLimit);
  const result = await checkRateLimit({
    namespace: cfg.namespace,
    identifier: "all",
    limit,
    windowSeconds: 3600,
  });

  const warningAt = Math.ceil(limit * GLOBAL_QUOTA_WARNING_RATIO);
  const usagePercent = Math.min(100, Math.round((result.count / limit) * 100));

  return {
    ...result,
    message: cfg.friendlyMessage,
    warningThresholdReached: result.count >= warningAt,
    usagePercent,
  };
}
