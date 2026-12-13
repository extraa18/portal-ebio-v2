import { sql } from "drizzle-orm";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";
import { getDb } from "@/db";
import { DEFAULT_SETTINGS, SYSTEM_RESERVED_SLUGS } from "@/db/defaults";
import { settings } from "@/db/schema";

export const SETTINGS_CACHE_TAG = "portal-settings";

function getDefaultSettingValue<T>(key: string, fallback: T): T {
  const entry = DEFAULT_SETTINGS.find((item) => item.key === key);
  return (entry?.value as T | undefined) ?? fallback;
}

async function fetchAllSettingsFromDb(): Promise<Record<string, unknown>> {
  const db = getDb();
  const rows = await db.select({ key: settings.key, value: settings.value }).from(settings);
  const map: Record<string, unknown> = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

const getCachedSettingsMap = unstable_cache(fetchAllSettingsFromDb, ["portal-settings-map-v1"], {
  revalidate: 300,
  tags: [SETTINGS_CACHE_TAG],
});

/**
 * Loads the entire `public.settings` table in a single cached query (5-min TTL + instant
 * on-demand invalidation via `revalidateTag` on Admin Panel saves), deduplicated per request
 * via `React.cache()`. Falls back safely outside Next.js (Vitest/CLI scripts).
 */
export const getAllSettingsMap = cache(async (): Promise<Record<string, unknown>> => {
  try {
    return await getCachedSettingsMap();
  } catch {
    try {
      return await fetchAllSettingsFromDb();
    } catch {
      return {};
    }
  }
});

/**
 * Reads a dynamic configuration entry from cached `public.settings`, falling back to
 * `DEFAULT_SETTINGS` if the key has not been customized yet.
 */
export async function getSettingValue<T>(key: string, fallback: T): Promise<T> {
  const map = await getAllSettingsMap();
  const val = map[key];
  if (val !== undefined && val !== null) {
    return val as T;
  }
  return getDefaultSettingValue<T>(key, fallback);
}

/**
 * Invalidates cached settings & ISR form pages immediately after an admin edits configuration.
 */
export function invalidateSettingsCache(): void {
  try {
    revalidateTag(SETTINGS_CACHE_TAG, { expire: 0 });
    revalidatePath("/sop", "layout");
    revalidatePath("/privasi");
    revalidatePath("/admin/pengaturan");
  } catch {
    // Safe no-op when invoked outside Next.js request context (e.g., CLI seed scripts)
  }
}

/**
 * Upserts a dynamic configuration entry into `public.settings` with admin attribution
 * and immediately invalidates the shared settings cache.
 */
export async function setSettingValue(params: {
  key: string;
  value: unknown;
  description?: string;
  updatedByAdminId?: number | null;
}): Promise<void> {
  const db = getDb();
  const defaultMeta = DEFAULT_SETTINGS.find((item) => item.key === params.key);
  const description = params.description ?? defaultMeta?.description ?? null;

  await db
    .insert(settings)
    .values({
      key: params.key,
      value: params.value,
      description,
      updatedBy: params.updatedByAdminId ?? null,
    })
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value: params.value,
        updatedBy: params.updatedByAdminId ?? null,
        updatedAt: sql`now()`,
      },
    });

  invalidateSettingsCache();
}

/**
 * Atomically upserts multiple configuration entries into `public.settings` in a single SQL
 * statement (prevents PgBouncer pool contention from parallel writes) and invalidates cache once.
 */
export async function setSettingValuesBatch(params: {
  entries: Array<{ key: string; value: unknown; description?: string }>;
  updatedByAdminId?: number | null;
}): Promise<void> {
  if (params.entries.length === 0) return;

  const db = getDb();
  const rows = params.entries.map((entry) => {
    const defaultMeta = DEFAULT_SETTINGS.find((item) => item.key === entry.key);
    return {
      key: entry.key,
      value: entry.value,
      description: entry.description ?? defaultMeta?.description ?? null,
      updatedBy: params.updatedByAdminId ?? null,
    };
  });

  await db
    .insert(settings)
    .values(rows)
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value: sql`excluded.value`,
        updatedBy: sql`excluded.updated_by`,
        updatedAt: sql`now()`,
      },
    });

  invalidateSettingsCache();
}

/**
 * Returns the merged, normalized list of reserved slugs (`SYSTEM_RESERVED_SLUGS` safety floor
 * combined with admin-editable `settings.reserved_slugs`).
 */
export async function getReservedSlugs(): Promise<string[]> {
  const dynamicSlugs = await getSettingValue<unknown>("reserved_slugs", [...SYSTEM_RESERVED_SLUGS]);
  const combined = new Set<string>(SYSTEM_RESERVED_SLUGS.map((s) => s.toLowerCase()));

  if (Array.isArray(dynamicSlugs)) {
    for (const item of dynamicSlugs) {
      if (typeof item === "string" && item.trim()) {
        combined.add(item.trim().toLowerCase());
      }
    }
  }

  return [...combined];
}

/**
 * Returns the normalized list of blocked destination domains from `settings.blocked_domains`.
 */
export async function getBlockedDomains(): Promise<string[]> {
  const raw = await getSettingValue<unknown>("blocked_domains", []);
  if (!Array.isArray(raw)) return [];

  return raw
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((domain) =>
      domain
        .trim()
        .toLowerCase()
        .replace(/\.+$/, "")
        .replace(/^(?:www\.)+/, ""),
    );
}

/**
 * Returns the normalized list of explicitly allowed punycode/IDN domains from
 * `settings.allowed_punycode_domains` (default empty to block IDN homographs, F-33).
 */
export async function getAllowedPunycodeDomains(): Promise<string[]> {
  const raw = await getSettingValue<unknown>("allowed_punycode_domains", []);
  if (!Array.isArray(raw)) return [];

  return raw
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((domain) => domain.trim().toLowerCase().replace(/\.+$/, ""));
}
