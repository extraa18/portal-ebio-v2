import { sql } from "drizzle-orm";
import postgres from "postgres";
import { getDb, type Database } from "@/db";
import { DEFAULT_SETTINGS, DEFAULT_TICKET_COUNTERS } from "@/db/defaults";
import { admins, settings, ticketCounters, type AdminRow } from "@/db/schema";
import { TEST_ADMIN, TEST_OPERATOR } from "./auth";

export interface SeededTestAccounts {
  admin: AdminRow;
  operator: AdminRow;
}

const globalForDb = globalThis as unknown as {
  postgresClient?: ReturnType<typeof postgres>;
  drizzleDb?: Database;
};

/**
 * Closes and clears the cached Drizzle / postgres.js singleton so integration
 * test processes exit cleanly without open TCP sockets.
 */
export async function closeTestDb(): Promise<void> {
  if (globalForDb.postgresClient) {
    await globalForDb.postgresClient.end({ timeout: 5 }).catch(() => undefined);
    globalForDb.postgresClient = undefined;
  }
  globalForDb.drizzleDb = undefined;
}

/**
 * Truncates all 13 public tables plus auth/storage shim tables (`RESTART IDENTITY CASCADE`)
 * and re-seeds clean defaults (`ticket_counters`, `settings`, and test `admin`/`operator`
 * accounts in both `public.admins` and `auth.users`).
 */
export async function resetAndSeedTestDb(options?: {
  extraAdmins?: Array<{
    id?: string;
    email: string;
    name: string;
    role: "admin" | "operator";
    active?: boolean;
  }>;
}): Promise<SeededTestAccounts> {
  const db = getDb();

  await db.execute(sql`
    TRUNCATE TABLE
      public.loan_items,
      public.loans,
      public.inventory_items,
      public.link_clicks,
      public.link_daily_stats,
      public.links,
      public.telegram_notifications,
      public.ticket_events,
      public.tickets,
      public.ticket_counters,
      public.rate_limits,
      public.settings,
      public.admins,
      auth.users,
      storage.objects
    RESTART IDENTITY CASCADE
  `);

  await db.insert(ticketCounters).values([...DEFAULT_TICKET_COUNTERS]);

  await db.insert(settings).values(
    DEFAULT_SETTINGS.map((entry) => ({
      key: entry.key,
      value: entry.value,
      description: entry.description,
    })),
  );

  // Seed matching `auth.users` rows so `private.is_admin()` / `private.is_super_admin()` RLS works
  await db.execute(sql`
    INSERT INTO auth.users (id, email, email_confirmed_at)
    VALUES
      (${TEST_ADMIN.userId}::uuid, ${TEST_ADMIN.email}, now()),
      (${TEST_OPERATOR.userId}::uuid, ${TEST_OPERATOR.email}, now())
    ON CONFLICT (id) DO NOTHING
  `);

  const insertedAdmins = await db
    .insert(admins)
    .values([
      {
        email: TEST_ADMIN.email,
        name: TEST_ADMIN.name,
        role: "admin",
        active: true,
      },
      {
        email: TEST_OPERATOR.email,
        name: TEST_OPERATOR.name,
        role: "operator",
        active: true,
      },
      ...(options?.extraAdmins ?? []).map((a) => ({
        email: a.email.trim().toLowerCase(),
        name: a.name,
        role: a.role,
        active: a.active ?? true,
      })),
    ])
    .returning();

  for (const extra of options?.extraAdmins ?? []) {
    if (extra.id) {
      await db.execute(sql`
        INSERT INTO auth.users (id, email, email_confirmed_at)
        VALUES (${extra.id}::uuid, ${extra.email.trim().toLowerCase()}, now())
        ON CONFLICT (id) DO NOTHING
      `);
    }
  }

  const adminRow = insertedAdmins.find((row) => row.email === TEST_ADMIN.email);
  const operatorRow = insertedAdmins.find((row) => row.email === TEST_OPERATOR.email);

  if (!adminRow || !operatorRow) {
    throw new Error("Failed to seed default test admin and operator rows.");
  }

  return { admin: adminRow, operator: operatorRow };
}

/**
 * Executes a SQL callback inside a transaction under a specific Postgres RLS role
 * (`anon` or `authenticated`) with optional `auth.uid()` JWT claim (`sub`), allowing
 * direct verification of `src/db/rls.sql` policies.
 */
export async function withPostgresRole<T>(
  role: "anon" | "authenticated",
  userUuid: string | null,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set for integration tests.");
  }

  const client = postgres(connectionString, { max: 1, prepare: false });
  try {
    return (await client.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL ROLE ${role}`);
      if (userUuid) {
        await tx`SELECT set_config('request.jwt.claim.sub', ${userUuid}, true)`;
      } else {
        await tx`SELECT set_config('request.jwt.claim.sub', '', true)`;
      }
      return fn(tx);
    })) as T;
  } finally {
    await client.end();
  }
}
