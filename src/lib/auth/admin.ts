import type { User } from "@supabase/supabase-js";
import { and, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { admins, type AdminRow } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AdminAuthResult =
  | { status: "unconfigured" }
  | { status: "unauthenticated" }
  | { status: "forbidden"; email: string | null; user: User }
  | { status: "authorized"; admin: AdminRow; user: User };

/**
 * Prevents open-redirect attacks on OAuth callback `next` query parameters.
 */
export function getSafeRedirectPath(rawNext: string | null | undefined, fallback = "/admin") {
  if (!rawNext) return fallback;
  if (!rawNext.startsWith("/") || rawNext.startsWith("//") || rawNext.startsWith("/\\")) {
    return fallback;
  }
  return rawNext;
}

/**
 * Checks whether the given email belongs to an active whitelisted admin/operator.
 */
export async function findActiveAdminByEmail(email: string): Promise<AdminRow | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const db = getDb();
  const [admin] = await db
    .select()
    .from(admins)
    .where(and(sql`lower(${admins.email}) = ${normalized}`, eq(admins.active, true)))
    .limit(1);

  return admin ?? null;
}

/**
 * Verifies the current Supabase Auth user via `getUser()` (never trusts client session or
 * `user_metadata`) and matches their verified email against the active `admins` whitelist.
 */
export async function getAuthenticatedAdmin(): Promise<AdminAuthResult> {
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
}

/**
 * Explicit server guard for Admin pages & Server Components (DEC-009).
 * Redirects unauthenticated visitors to /admin/login and non-whitelisted accounts
 * to the friendly /akses-ditolak page.
 */
export async function requireAdminPage(): Promise<{ admin: AdminRow; user: User }> {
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
