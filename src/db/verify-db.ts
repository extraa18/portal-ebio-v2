import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { admins, settings, ticketCounters } from "./schema";

config({ path: ".env.local" });
config({ path: ".env" });

async function verifyDb() {
  const databaseUrl = process.env.DATABASE_URL;
  const directUrl = process.env.DIRECT_URL ?? databaseUrl;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!databaseUrl || !directUrl || !supabaseUrl || !publishableKey) {
    throw new Error("Missing required Supabase / database environment variables in .env.local.");
  }

  // 1. Verify Drizzle through Transaction Pooler (port 6543, prepare: false)
  const pooled = postgres(databaseUrl, {
    prepare: false,
    max_pipeline: 1,
    scheduler: false,
    fetch_types: false,
    max: 5,
    connect_timeout: 15,
    query_timeout: 15,
  });
  const db = drizzle(pooled);
  const [counterRows, settingRows, adminRows] = await Promise.all([
    db.select().from(ticketCounters),
    db.select({ key: settings.key }).from(settings),
    db.select({ id: admins.id, role: admins.role, active: admins.active }).from(admins),
  ]);
  await pooled.end({ timeout: 3 });

  console.log("1) Transaction Pooler + Drizzle OK:", {
    ticketCounters: counterRows.map((c) => `${c.prefix}:${c.lastNumber}`),
    settingsCount: settingRows.length,
    activeAdmins: adminRows.filter((a) => a.active).length,
    roles: adminRows.map((a) => a.role),
  });

  // 2. Verify all public tables have RLS enabled & check Storage buckets
  const direct = postgres(directUrl, { prepare: false, max: 1, connect_timeout: 15 });
  const rlsRows = await direct<{ tablename: string; rowsecurity: boolean }[]>`
    select tablename, rowsecurity
    from pg_tables
    where schemaname = 'public'
    order by tablename
  `;
  const rlsDisabled = rlsRows.filter((r) => !r.rowsecurity).map((r) => r.tablename);
  const buckets = await direct<{ id: string; public: boolean; file_size_limit: number }[]>`
    select id, public, file_size_limit
    from storage.buckets
    where id in ('inventory-catalog', 'inventory-proofs')
    order by id
  `;
  const policyCount = await direct<{ cnt: number }[]>`
    select count(*)::int as cnt from pg_policies where schemaname in ('public', 'storage')
  `;
  await direct.end({ timeout: 3 });

  console.log("2) Schema & Storage OK:", {
    publicTables: rlsRows.length,
    rlsDisabled,
    totalPolicies: policyCount[0]?.cnt ?? 0,
    buckets,
  });

  // 3. Live anon RLS isolation test via Supabase Data API (publishable key)
  const anon = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false },
  });
  const protectedTables = [
    "admins",
    "settings",
    "ticket_counters",
    "tickets",
    "ticket_events",
    "telegram_notifications",
    "links",
    "link_clicks",
    "link_daily_stats",
    "loans",
    "loan_items",
    "rate_limits",
  ] as const;

  const anonChecks = await Promise.all(
    protectedTables.map(async (tbl) => {
      const { data, error } = await anon.from(tbl).select("*").limit(5);
      return { tbl, rows: data?.length ?? 0, error: error?.code ?? null };
    }),
  );

  const leaks = anonChecks.filter((c) => c.rows > 0);
  const invCheck = await anon.from("inventory_items").select("id").limit(5);

  console.log("3) Live Anon RLS Isolation:", {
    protectedChecked: anonChecks.length,
    leaks,
    publicInventoryReadOk: !invCheck.error,
    publicInventoryRows: invCheck.data?.length ?? 0,
  });

  if (leaks.length > 0 || rlsDisabled.length > 0 || buckets.length !== 2) {
    process.exit(1);
  }
}

verifyDb().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
