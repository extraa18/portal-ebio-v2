import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { DEFAULT_SETTINGS, SYSTEM_RESERVED_SLUGS } from "@/db/defaults";
import { settings } from "@/db/schema";

function getDefaultSettingValue<T>(key: string, fallback: T): T {
  const entry = DEFAULT_SETTINGS.find((item) => item.key === key);
  return (entry?.value as T | undefined) ?? fallback;
}

/**
 * Reads a dynamic configuration entry from `public.settings`, falling back to
 * `DEFAULT_SETTINGS` if the key has not been customized yet.
 */
export async function getSettingValue<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = getDb();
    const [row] = await db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, key))
      .limit(1);

    if (row?.value !== undefined && row.value !== null) {
      return row.value as T;
    }
  } catch {
    // Graceful fallback to defaults during build or if DB is temporarily unreachable
  }

  return getDefaultSettingValue<T>(key, fallback);
}

/**
 * Upserts a dynamic configuration entry into `public.settings` with admin attribution.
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
        .replace(/^www\./, ""),
    );
}
