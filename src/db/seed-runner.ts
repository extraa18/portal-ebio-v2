import { and, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DEFAULT_SETTINGS, DEFAULT_TICKET_COUNTERS } from "./defaults";
import { admins, settings, ticketCounters } from "./schema";

const PLACEHOLDER_ADMIN_EMAILS = new Set([
  "ebio.pens@example.com",
  "admin@example.com",
  "your-email@gmail.com",
]);

export interface SeedDatabaseOptions {
  initialAdminEmail?: string;
  initialAdminName?: string;
}

export interface SeedDatabaseResult {
  seededInitialAdmin: boolean;
  activeAdminCount: number;
  warning: string | null;
}

/**
 * Idempotent database seeder shared by `npm run db:seed` and integration tests (F-49).
 * Preserves all existing admin settings and counters, seeds the first super-admin when a
 * non-placeholder `SEED_INITIAL_ADMIN_EMAIL` is provided, and warns explicitly if 0 active
 * super-admins remain after seeding.
 */
export async function seedDatabase<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
  options: SeedDatabaseOptions = {},
): Promise<SeedDatabaseResult> {
  await db
    .insert(ticketCounters)
    .values([...DEFAULT_TICKET_COUNTERS])
    .onConflictDoNothing();

  await db
    .insert(settings)
    .values(
      DEFAULT_SETTINGS.map((entry) => ({
        key: entry.key,
        value: entry.value,
        description: entry.description,
      })),
    )
    .onConflictDoNothing();

  const normalizedEmail = options.initialAdminEmail?.trim().toLowerCase() ?? "";
  const normalizedName = options.initialAdminName?.trim() || "Admin E-BIO";
  const isValidRealEmail =
    normalizedEmail.includes("@") &&
    !PLACEHOLDER_ADMIN_EMAILS.has(normalizedEmail) &&
    !normalizedEmail.endsWith("@example.com");

  let seededInitialAdmin = false;
  if (isValidRealEmail) {
    await db
      .insert(admins)
      .values({
        email: normalizedEmail,
        name: normalizedName,
        role: "admin",
        active: true,
      })
      .onConflictDoNothing();
    seededInitialAdmin = true;
  }

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(admins)
    .where(and(eq(admins.active, true), eq(admins.role, "admin")));

  const activeAdminCount = Number(countRow?.total ?? 0);
  const warning =
    activeAdminCount === 0
      ? "PERINGATAN: Belum ada satu pun Admin Penuh aktif di tabel public.admins (0 admin). Isi SEED_INITIAL_ADMIN_EMAIL dengan email Google asli kamu di .env.local lalu jalankan ulang `npm run db:seed` agar dapat masuk ke /admin."
      : null;

  return {
    seededInitialAdmin,
    activeAdminCount,
    warning,
  };
}
