import type { User } from "@supabase/supabase-js";
import { and, eq, sql } from "drizzle-orm";
import { revalidateTag, unstable_cache } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { admins, type AdminRow } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const ADMIN_WHITELIST_CACHE_TAG = "portal-admins";

export type AdminAuthResult =
  | { status: "unconfigured" }
  | { status: "unauthenticated" }
  | { status: "forbidden"; email: string | null; user: User }
  | { status: "authorized"; admin: AdminRow; user: User };

const SAFE_REDIRECT_DUMMY_BASE = "https://portal.invalid";
const ASCII_CONTROL_OR_DEL_RE = /[\u0000-\u001f\u007f]/;
const ENCODED_CONTROL_RE = /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i;

/**
 * Prevents open-redirect attacks on OAuth callback `next` query parameters.
 * Rejects ASCII control characters / DEL, backslashes, protocol-relative URLs,
 * cross-origin URLs, and any path outside `/admin`.
 */
export function getSafeRedirectPath(rawNext: string | null | undefined, fallback = "/admin") {
  if (!rawNext) return fallback;
  if (
    ASCII_CONTROL_OR_DEL_RE.test(rawNext) ||
    ENCODED_CONTROL_RE.test(rawNext) ||
    rawNext.includes("\\") ||
    !rawNext.startsWith("/") ||
    rawNext.startsWith("//")
  ) {
    return fallback;
  }

  try {
    const resolved = new URL(rawNext, SAFE_REDIRECT_DUMMY_BASE);
    if (resolved.origin !== SAFE_REDIRECT_DUMMY_BASE) {
      return fallback;
    }
    if (resolved.pathname !== "/admin" && !resolved.pathname.startsWith("/admin/")) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

async function fetchActiveAdminRowByEmail(normalizedEmail: string): Promise<AdminRow | null> {
  const db = getDb();
  const [admin] = await db
    .select()
    .from(admins)
    .where(and(sql`lower(${admins.email}) = ${normalizedEmail}`, eq(admins.active, true)))
    .limit(1);

  return admin ?? null;
}

const getCachedAdminRowByEmail = unstable_cache(
  fetchActiveAdminRowByEmail,
  ["portal-active-admin-v1"],
  { revalidate: 120, tags: [ADMIN_WHITELIST_CACHE_TAG] },
);

export function invalidateAdminWhitelistCache(): void {
  try {
    revalidateTag(ADMIN_WHITELIST_CACHE_TAG, { expire: 0 });
  } catch {
    // Safe no-op outside Next.js request context
  }
}

/**
 * Checks whether the given email belongs to an active whitelisted admin/operator.
 * Uses tag-cached lookup (immediately invalidated on admin mutations) with safe fallback.
 */
export async function findActiveAdminByEmail(email: string): Promise<AdminRow | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  let row: AdminRow | null = null;
  try {
    row = await getCachedAdminRowByEmail(normalized);
  } catch {
    row = await fetchActiveAdminRowByEmail(normalized);
  }

  if (!row) return null;

  // Ensure Date fields stay proper Date instances even after JSON cache serialization
  return {
    ...row,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

/**
 * Verifies the current Supabase Auth user via `getUser()` (never trusts client session or
 * `user_metadata`) and matches their verified email against the active `admins` whitelist.
 * Wrapped in `React.cache()` so `admin/layout.tsx` and nested `page.tsx` deduplicate into
 * a single auth check per server request (DEC-018).
 */
export const getAuthenticatedAdmin = cache(async (): Promise<AdminAuthResult> => {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    !process.env.DATABASE_URL
  ) {
    return { status: "unconfigured" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { status: "unauthenticated" };
  }

  const email = user.email?.trim().toLowerCase() ?? null;
  if (!email) {
    return { status: "forbidden", email: null, user };
  }

  const admin = await findActiveAdminByEmail(email);
  if (!admin) {
    return { status: "forbidden", email, user };
  }

  return { status: "authorized", admin, user };
});

/**
 * Explicit server guard for Admin pages & Server Components (DEC-009 / D11).
 * Redirects unauthenticated visitors to /admin/login, non-whitelisted accounts
 * to /akses-ditolak, and operators accessing super-admin-only pages to /akses-ditolak?reason=admin_only.
 */
export async function requireAdminPage(options?: {
  superAdminOnly?: boolean;
}): Promise<{ admin: AdminRow; user: User }> {
  const result = await getAuthenticatedAdmin();

  if (result.status === "unconfigured") {
    redirect("/admin/login?error=config_missing");
  }
  if (result.status === "unauthenticated") {
    redirect("/admin/login");
  }
  if (result.status === "forbidden") {
    redirect("/akses-ditolak");
  }
  if (options?.superAdminOnly && result.admin.role !== "admin") {
    redirect("/akses-ditolak?reason=admin_only");
  }

  return { admin: result.admin, user: result.user };
}

/**
 * Explicit server guard for Route Handlers & Server Actions that mutate data (DEC-009).
 * Throws an Error with a stable code so handlers can return HTTP 401/403 cleanly.
 */
export async function requireAdminApi(options?: { superAdminOnly?: boolean }): Promise<{
  admin: AdminRow;
  user: User;
}> {
  const result = await getAuthenticatedAdmin();

  if (result.status === "unconfigured") {
    throw new Error("AUTH_UNCONFIGURED");
  }
  if (result.status === "unauthenticated") {
    throw new Error("AUTH_UNAUTHORIZED");
  }
  if (result.status === "forbidden") {
    throw new Error("AUTH_FORBIDDEN");
  }
  if (options?.superAdminOnly && result.admin.role !== "admin") {
    throw new Error("AUTH_SUPER_ADMIN_REQUIRED");
  }

  return { admin: result.admin, user: result.user };
}
