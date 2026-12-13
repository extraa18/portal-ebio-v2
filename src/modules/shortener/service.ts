import { and, desc, eq, gt, ilike, isNull, lte, or, sql } from "drizzle-orm";
import { revalidateTag, unstable_cache } from "next/cache";
import { getDb } from "@/db";
import { linkClicks, linkDailyStats, links, type LinkRow } from "@/db/schema";
import { type ClickDevice } from "@/lib/ip";
import { getAllowedPunycodeDomains, getBlockedDomains, getReservedSlugs } from "@/lib/settings";
import {
  generateReadableSlug,
  normalizeSlug,
  validateExpiresAt,
  validateSlug,
  validateTargetUrl,
} from "./validation";

export interface ShortenerPolicy {
  reservedSlugs: string[];
  blockedDomains: string[];
  allowedPunycodeDomains: string[];
  ownHosts: string[];
}

export async function getShortenerPolicy(requestHost?: string | null): Promise<ShortenerPolicy> {
  const [reservedSlugs, blockedDomains, allowedPunycodeDomains] = await Promise.all([
    getReservedSlugs(),
    getBlockedDomains(),
    getAllowedPunycodeDomains(),
  ]);

  const ownHosts: string[] = [];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      ownHosts.push(new URL(appUrl).hostname.toLowerCase());
    } catch {
      // Ignore malformed env fallback
    }
  }
  if (requestHost) {
    ownHosts.push(requestHost.toLowerCase().replace(/:\d+$/, ""));
  }

  return {
    reservedSlugs,
    blockedDomains,
    allowedPunycodeDomains,
    ownHosts: [...new Set(ownHosts)],
  };
}

export type SlugAvailabilityResult =
  | { available: true; slug: string; message: string }
  | { available: false; slug: string; code: string; message: string };

export async function checkSlugAvailability(rawSlug: string): Promise<SlugAvailabilityResult> {
  const reservedSlugs = await getReservedSlugs();
  const validation = validateSlug(rawSlug, reservedSlugs);

  if (!validation.valid) {
    return {
      available: false,
      slug: normalizeSlug(rawSlug),
      code: validation.code,
      message: validation.message,
    };
  }

  const db = getDb();
  const [existing] = await db
    .select({ id: links.id })
    .from(links)
    .where(eq(links.slug, validation.slug))
    .limit(1);

  if (existing) {
    return {
      available: false,
      slug: validation.slug,
      code: "TAKEN",
      message: `Alias "${validation.slug}" sudah dipakai. Coba kombinasi lain.`,
    };
  }

  return {
    available: true,
    slug: validation.slug,
    message: `Alias "${validation.slug}" tersedia.`,
  };
}

export interface CreateShortlinkParams {
  targetUrl: string;
  customSlug?: string;
  title?: string;
  expiresAt?: string | null;
  createdByAdminId?: number | null;
  creatorIpHash?: string | null;
  requestHost?: string | null;
}

export type CreateShortlinkResult =
  | { ok: true; link: LinkRow }
  | {
      ok: false;
      status: number;
      field?: "targetUrl" | "customSlug" | "expiresAt";
      message: string;
    };

export async function createShortlink(
  params: CreateShortlinkParams,
): Promise<CreateShortlinkResult> {
  const policy = await getShortenerPolicy(params.requestHost);

  const urlCheck = validateTargetUrl(params.targetUrl, {
    blockedDomains: policy.blockedDomains,
    ownHosts: policy.ownHosts,
    allowedPunycodeDomains: policy.allowedPunycodeDomains,
  });
  if (!urlCheck.valid) {
    return { ok: false, status: 400, field: "targetUrl", message: urlCheck.message };
  }

  const expiryCheck = validateExpiresAt(params.expiresAt);
  if (!expiryCheck.valid) {
    return { ok: false, status: 400, field: "expiresAt", message: expiryCheck.message };
  }

  const db = getDb();
  const trimmedTitle = params.title?.trim() || null;
  const hasCustomSlug = Boolean(params.customSlug?.trim());

  if (hasCustomSlug) {
    const slugCheck = validateSlug(params.customSlug!, policy.reservedSlugs);
    if (!slugCheck.valid) {
      return { ok: false, status: 400, field: "customSlug", message: slugCheck.message };
    }

    try {
      const [created] = await db
        .insert(links)
        .values({
          slug: slugCheck.slug,
          targetUrl: urlCheck.url,
          title: trimmedTitle,
          createdByAdminId: params.createdByAdminId ?? null,
          creatorIpHash: params.creatorIpHash ?? null,
          expiresAt: expiryCheck.date,
          active: true,
        })
        .returning();

      if (!created) {
        return { ok: false, status: 500, message: "Gagal menyimpan tautan pendek. Coba lagi." };
      }

      invalidateShortlinkCache(created.slug);
      return { ok: true, link: created };
    } catch (error: unknown) {
      const pgCode =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code)
          : "";
      if (pgCode === "23505") {
        return {
          ok: false,
          status: 409,
          field: "customSlug",
          message: `Alias "${slugCheck.slug}" baru saja dipakai orang lain. Silakan pilih alias lain.`,
        };
      }
      throw error;
    }
  }

  // Auto-generate readable random slug with collision retries
  const reservedSet = new Set(policy.reservedSlugs);
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateReadableSlug(attempt < 4 ? 6 : 8);
    if (reservedSet.has(candidate)) continue;

    try {
      const [created] = await db
        .insert(links)
        .values({
          slug: candidate,
          targetUrl: urlCheck.url,
          title: trimmedTitle,
          createdByAdminId: params.createdByAdminId ?? null,
          creatorIpHash: params.creatorIpHash ?? null,
          expiresAt: expiryCheck.date,
          active: true,
        })
        .returning();

      if (created) {
        invalidateShortlinkCache(created.slug);
        return { ok: true, link: created };
      }
    } catch (error: unknown) {
      const pgCode =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code)
          : "";
      if (pgCode === "23505") continue;
      throw error;
    }
  }

  return {
    ok: false,
    status: 500,
    message: "Gagal menghasilkan alias acak yang unik. Coba ulangi beberapa saat lagi.",
  };
}

export const SHORTLINK_CACHE_TAG = "portal-shortlinks";

function getShortlinkSlugTag(slug: string): string {
  return `shortlink:${normalizeSlug(slug)}`;
}

/**
 * Immediately expires cached lookup data for a specific shortlink slug so admin
 * edits, deactivations, deletions, and newly created slugs take effect instantly.
 */
export function invalidateShortlinkCache(slug: string): void {
  const normalized = normalizeSlug(slug);
  if (!normalized) return;
  try {
    revalidateTag(getShortlinkSlugTag(normalized), { expire: 0 });
  } catch {
    // Safe no-op when invoked outside Next.js request context (e.g., CLI scripts / Vitest)
  }
}

async function fetchLinkBySlugFromDb(slug: string): Promise<LinkRow | null> {
  const db = getDb();
  const [link] = await db.select().from(links).where(eq(links.slug, slug)).limit(1);
  return link ?? null;
}

/**
 * Fast case-insensitive slug lookup for root redirect `/[slug]`.
 * Uses a 60-second per-slug Next.js Data Cache (`unstable_cache`) with instant
 * on-demand invalidation on create/edit/toggle/delete so viral broadcast traffic
 * (hundreds of clicks/sec) stays under ~2ms without overwhelming Supabase pooler.
 */
export async function findLinkBySlug(rawSlug: string): Promise<LinkRow | null> {
  const slug = normalizeSlug(rawSlug);
  if (!slug) return null;

  let row: LinkRow | null = null;
  try {
    const getCached = unstable_cache(
      async () => fetchLinkBySlugFromDb(slug),
      ["shortlink-by-slug-v1", slug],
      {
        revalidate: 60,
        tags: [SHORTLINK_CACHE_TAG, getShortlinkSlugTag(slug)],
      },
    );
    row = await getCached();
  } catch {
    row = await fetchLinkBySlugFromDb(slug);
  }

  if (!row) return null;

  // Revive Date fields serialized as ISO strings by Next.js JSON cache
  return {
    ...row,
    expiresAt: row.expiresAt ? new Date(row.expiresAt) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

/**
 * Asynchronously records a click event and increments the lifetime counter.
 * Designed to execute inside Next.js `after()` so redirects return immediately.
 */
export async function recordLinkClick(params: {
  linkId: number;
  device: ClickDevice;
  referrer: string;
  ipHash: string;
}): Promise<void> {
  const db = getDb();

  // Single atomic CTE statement: 1 DB roundtrip + 1 pool connection even during traffic spikes
  await db.execute(sql`
    with inserted as (
      insert into public.link_clicks (link_id, device, referrer, ip_hash)
      values (${params.linkId}, ${params.device}, ${params.referrer}, ${params.ipHash})
      returning link_id
    )
    update public.links
    set click_count = click_count + 1
    where id = (select link_id from inserted)
  `);
}

export type AdminLinkFilter = "all" | "active" | "inactive" | "expired";

export async function listLinksForAdmin(params: {
  search?: string;
  status?: AdminLinkFilter;
  limit?: number;
}) {
  const db = getDb();
  const now = new Date();
  const conditions = [];

  if (params.search?.trim()) {
    const pattern = `%${params.search.trim()}%`;
    conditions.push(
      or(ilike(links.slug, pattern), ilike(links.targetUrl, pattern), ilike(links.title, pattern)),
    );
  }

  if (params.status === "active") {
    conditions.push(
      and(eq(links.active, true), or(isNull(links.expiresAt), gt(links.expiresAt, now))),
    );
  } else if (params.status === "inactive") {
    conditions.push(eq(links.active, false));
  } else if (params.status === "expired") {
    conditions.push(and(eq(links.active, true), lte(links.expiresAt, now)));
  }

  const rows = await db
    .select()
    .from(links)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(links.createdAt))
    .limit(params.limit ?? 100);

  return rows;
}

export interface LinkAnalyticsData {
  link: LinkRow;
  isExpired: boolean;
  dailySeries: Array<{ date: string; clicks: number }>;
  devices: Array<{ device: string; clicks: number; percent: number }>;
  topReferrers: Array<{ referrer: string; clicks: number; percent: number }>;
  trackedClicksTotal: number;
}

/**
 * Merges historical `link_daily_stats` (post-12-month retention rollup) with raw `link_clicks`
 * so per-link analytics remain accurate across any retention window.
 */
export async function getLinkAnalytics(
  linkId: number,
  windowDays = 30,
): Promise<LinkAnalyticsData | null> {
  const db = getDb();
  const [link] = await db.select().from(links).where(eq(links.id, linkId)).limit(1);
  if (!link) return null;

  const [rollupRows, rawClickRows] = await Promise.all([
    db
      .select()
      .from(linkDailyStats)
      .where(eq(linkDailyStats.linkId, linkId))
      .orderBy(linkDailyStats.statDate),
    db
      .select({
        clickedAt: linkClicks.clickedAt,
        device: linkClicks.device,
        referrer: linkClicks.referrer,
      })
      .from(linkClicks)
      .where(eq(linkClicks.linkId, linkId)),
  ]);

  // Map date -> click count, prioritizing rollup dates if already rolled up to avoid double-counting
  const dailyMap = new Map<string, number>();
  const rolledDates = new Set<string>();
  const deviceTotals = new Map<string, number>();
  const referrerTotals = new Map<string, number>();

  for (const row of rollupRows) {
    rolledDates.add(row.statDate);
    dailyMap.set(row.statDate, (dailyMap.get(row.statDate) ?? 0) + row.totalClicks);

    for (const [dev, count] of Object.entries(row.deviceBreakdown ?? {})) {
      deviceTotals.set(dev, (deviceTotals.get(dev) ?? 0) + Number(count || 0));
    }
    for (const [ref, count] of Object.entries(row.referrerBreakdown ?? {})) {
      referrerTotals.set(ref, (referrerTotals.get(ref) ?? 0) + Number(count || 0));
    }
  }

  for (const click of rawClickRows) {
    // Format date in WIB (+07:00) for Indonesian organization reporting
    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(click.clickedAt);

    if (rolledDates.has(dateKey)) continue;

    dailyMap.set(dateKey, (dailyMap.get(dateKey) ?? 0) + 1);
    const dev = click.device || "unknown";
    deviceTotals.set(dev, (deviceTotals.get(dev) ?? 0) + 1);
    const ref = click.referrer || "direct";
    referrerTotals.set(ref, (referrerTotals.get(ref) ?? 0) + 1);
  }

  // Build continuous zero-filled daily series for the last `windowDays` days (WIB)
  const dailySeries: Array<{ date: string; clicks: number }> = [];
  const today = new Date();
  for (let offset = windowDays - 1; offset >= 0; offset--) {
    const d = new Date(today.getTime() - offset * 86_400_000);
    const key = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
    dailySeries.push({ date: key, clicks: dailyMap.get(key) ?? 0 });
  }

  const trackedClicksTotal = [...deviceTotals.values()].reduce((sum, n) => sum + n, 0);
  const denom = Math.max(1, trackedClicksTotal);

  const devices = [...deviceTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([device, clicks]) => ({
      device,
      clicks,
      percent: Math.round((clicks / denom) * 100),
    }));

  const topReferrers = [...referrerTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([referrer, clicks]) => ({
      referrer,
      clicks,
      percent: Math.round((clicks / denom) * 100),
    }));

  const isExpired = Boolean(link.expiresAt && link.expiresAt.getTime() <= today.getTime());

  return {
    link,
    isExpired,
    dailySeries,
    devices,
    topReferrers,
    trackedClicksTotal,
  };
}
