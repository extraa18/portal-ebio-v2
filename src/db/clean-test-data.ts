import { spawnSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import postgres from "postgres";
import { logSafeError } from "../lib/safe-log";

export const PROOFS_BUCKET = "inventory-proofs";
const STORAGE_LIST_PAGE_SIZE = 500;
const STORAGE_LIST_MAX_PAGES = 50;
const STORAGE_LIST_MAX_DEPTH = 5;
const STORAGE_REMOVE_BATCH_SIZE = 100;

export const CLEARED_TABLES = [
  "tickets",
  "loans",
  "loan_items",
  "ticket_events",
  "telegram_notifications",
  "link_clicks",
  "rate_limits",
] as const;

export type ClearedTableName = (typeof CLEARED_TABLES)[number];

export interface CleanTestDataCliArgs {
  write: boolean;
  confirmHost: string | null;
  confirmRef: string | null;
}

export interface DatabaseTargetInfo {
  host: string;
  port: string;
  dbName: string;
  /** Supabase project ref extracted from pooler username (`postgres.<ref>`) or direct host (`db.<ref>.supabase.co`). */
  projectRef: string | null;
  /** Safe display string without username, password, or query parameters. */
  display: string;
}

export interface DbSnapshot {
  cleared: Record<ClearedTableName, number>;
  ticketCounters: Array<{ service: string; prefix: string; lastNumber: number }>;
  preserved: {
    inventoryItemsTotal: number;
    inventoryItemsActive: number;
    inventoryItemsInactive: number;
    settingsTotal: number;
    hasTelegramRouting: boolean;
    adminsTotal: number;
    adminsActive: number;
    linksTotal: number;
    linkDailyStatsTotal: number;
  };
}

export interface CleanTestDataResult {
  mode: "dry-run" | "write";
  target: DatabaseTargetInfo;
  before: DbSnapshot;
  after: DbSnapshot | null;
  proofObjectsBefore: number;
  proofObjectsDeleted: number;
  proofObjectsFailed: number;
  proofObjectsAfter: number | null;
  preservedMismatch: string[];
}

export interface CleanTestDataOptions {
  databaseUrl: string;
  directUrl?: string | null;
  write: boolean;
  confirmHost: string | null;
  confirmRef: string | null;
  supabaseUrl?: string | null;
  serviceRoleKey?: string | null;
  /** Optional custom logger (defaults to console.log). */
  log?: (message: string) => void;
}

/**
 * Parses CLI flags for `db:clean-test-data`.
 * Defaults strictly to dry-run unless `--write` is explicitly supplied.
 */
export function parseCleanTestDataArgs(argv: string[]): CleanTestDataCliArgs {
  let write = false;
  let explicitDryRun = false;
  let confirmHost: string | null = null;
  let confirmRef: string | null = null;

  for (const arg of argv) {
    if (arg === "--write") {
      write = true;
    } else if (arg === "--dry-run") {
      explicitDryRun = true;
    } else if (arg.startsWith("--confirm-host=")) {
      const value = arg.slice("--confirm-host=".length).trim();
      if (!value) {
        throw new Error("Nilai --confirm-host=<host> tidak boleh kosong.");
      }
      confirmHost = value;
    } else if (arg === "--confirm-host") {
      throw new Error("Gunakan format --confirm-host=<host> (dengan tanda '=').");
    } else if (arg.startsWith("--confirm-ref=")) {
      const value = arg.slice("--confirm-ref=".length).trim();
      if (!value) {
        throw new Error("Nilai --confirm-ref=<ref> tidak boleh kosong.");
      }
      confirmRef = value;
    } else if (arg === "--confirm-ref") {
      throw new Error("Gunakan format --confirm-ref=<ref> (dengan tanda '=').");
    } else {
      throw new Error(
        `Argumen tidak dikenal: "${arg}". Flag yang didukung: --dry-run, --write, --confirm-host=<host>, --confirm-ref=<ref>.`,
      );
    }
  }

  if (write && explicitDryRun) {
    throw new Error("Flag --write dan --dry-run tidak boleh digunakan bersamaan.");
  }

  return { write, confirmHost, confirmRef };
}

function normalizeHost(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
}

function normalizeRef(ref: string): string {
  return ref.trim().toLowerCase();
}

function extractProjectRef(parsed: URL): string | null {
  let decodedUser = "";
  try {
    decodedUser = decodeURIComponent(parsed.username);
  } catch {
    decodedUser = parsed.username;
  }

  let poolerRef: string | null = null;
  if (decodedUser.toLowerCase().startsWith("postgres.")) {
    const candidate = normalizeRef(decodedUser.slice("postgres.".length));
    if (/^[a-z0-9][a-z0-9_-]*$/i.test(candidate)) {
      poolerRef = candidate;
    }
  }

  const directMatch = parsed.hostname.match(/^db\.([a-z0-9-]+)\.supabase\.co$/i);
  const directRef = directMatch ? normalizeRef(directMatch[1]!) : null;

  if (poolerRef && directRef && poolerRef !== directRef) {
    throw new Error(
      `Konflik project ref pada DATABASE_URL: username merujuk '${poolerRef}', tetapi hostname merujuk '${directRef}'.`,
    );
  }

  return poolerRef ?? directRef ?? null;
}

/**
 * Parses DATABASE_URL into a safe host:port/dbName + projectRef representation (never exposing username or password).
 */
export function parseDatabaseTarget(databaseUrl: string): DatabaseTargetInfo {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("Format DATABASE_URL tidak valid (bukan URI PostgreSQL yang dapat dibaca).");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL harus menggunakan skema postgres:// atau postgresql://.");
  }

  const host = normalizeHost(parsed.hostname);
  if (!host) {
    throw new Error("DATABASE_URL tidak memuat host database.");
  }

  const port = parsed.port || "5432";
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, "")) || "postgres";
  const projectRef = extractProjectRef(parsed);

  return {
    host,
    port,
    dbName,
    projectRef,
    display: `${host}:${port}/${dbName}`,
  };
}

/**
 * Enforces explicit host AND Supabase project-ref confirmation before allowing any destructive write.
 * Because Supabase pooler hosts are shared across projects, the project ref is the real target guard.
 */
export function assertWriteHostConfirmation(
  target: DatabaseTargetInfo,
  confirmHost: string | null,
  confirmRef: string | null,
): void {
  if (!confirmHost) {
    throw new Error(
      [
        `Penulisan dibatalkan: mode --write wajib disertai --confirm-host=${target.host} dan --confirm-ref=${target.projectRef ?? "<ref>"}`,
        `Target DATABASE_URL: ${target.display}`,
      ].join("\n"),
    );
  }

  const normalizedConfirmHost = normalizeHost(confirmHost);
  if (normalizedConfirmHost !== target.host) {
    throw new Error(
      [
        `Penulisan dibatalkan: --confirm-host=${confirmHost} tidak cocok dengan host DATABASE_URL (${target.host}).`,
        `Target DATABASE_URL: ${target.display}`,
      ].join("\n"),
    );
  }

  if (!target.projectRef) {
    throw new Error(
      [
        "Penulisan dibatalkan: project ref tidak dapat ditentukan dari DATABASE_URL.",
        `Target DATABASE_URL: ${target.display}`,
        "Pastikan DATABASE_URL memakai format pooler Supabase (username 'postgres.<ref>') atau koneksi langsung ('db.<ref>.supabase.co') agar target proyek dapat dipastikan.",
      ].join("\n"),
    );
  }

  if (!confirmRef) {
    throw new Error(
      [
        `Penulisan dibatalkan: mode --write wajib disertai --confirm-ref=${target.projectRef} (host pooler dipakai bersama banyak proyek Supabase).`,
        `Target DATABASE_URL: ${target.display}`,
        `Project ref: ${target.projectRef}`,
      ].join("\n"),
    );
  }

  const normalizedConfirmRef = normalizeRef(confirmRef);
  if (normalizedConfirmRef !== target.projectRef) {
    throw new Error(
      [
        `Penulisan dibatalkan: --confirm-ref=${confirmRef} tidak cocok dengan project ref DATABASE_URL (${target.projectRef}).`,
        `Target DATABASE_URL: ${target.display}`,
      ].join("\n"),
    );
  }
}

type ListedEntry = {
  name: string;
  id?: string | null;
  metadata?: Record<string, unknown> | null;
};

/**
 * Recursively lists every object path in the `inventory-proofs` Storage bucket
 * (skipping Supabase `.emptyFolderPlaceholder` entries).
 */
export async function listAllProofObjects(
  supabase: SupabaseClient,
  bucket: string = PROOFS_BUCKET,
): Promise<string[]> {
  const paths: string[] = [];

  async function walk(prefix: string, depth: number): Promise<void> {
    if (depth > STORAGE_LIST_MAX_DEPTH) {
      throw new Error(
        `Kedalaman folder Storage melebihi batas (${STORAGE_LIST_MAX_DEPTH}) di ${bucket}/${prefix}.`,
      );
    }

    for (let page = 0; page < STORAGE_LIST_MAX_PAGES; page++) {
      const offset = page * STORAGE_LIST_PAGE_SIZE;
      const { data, error } = await supabase.storage
        .from(bucket)
        .list(prefix, { limit: STORAGE_LIST_PAGE_SIZE, offset });

      if (error || !Array.isArray(data)) {
        throw new Error(
          `Gagal membaca daftar objek Storage di ${bucket}/${prefix || "(root)"}: ${error?.message ?? "respons kosong"}`,
        );
      }

      for (const raw of data as ListedEntry[]) {
        const name = raw?.name;
        if (!name || name === ".emptyFolderPlaceholder") continue;

        const fullPath = prefix ? `${prefix}/${name}` : name;
        const isFolder = raw.id === null && (raw.metadata === null || raw.metadata === undefined);
        if (isFolder) {
          await walk(fullPath, depth + 1);
        } else {
          paths.push(fullPath);
        }
      }

      if (data.length < STORAGE_LIST_PAGE_SIZE) {
        break;
      }
    }
  }

  await walk("", 0);
  paths.sort((a, b) => a.localeCompare(b));
  return paths;
}

async function removeProofObjects(
  supabase: SupabaseClient,
  paths: string[],
  bucket: string = PROOFS_BUCKET,
): Promise<{ deletedCount: number; failedCount: number }> {
  let deletedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < paths.length; i += STORAGE_REMOVE_BATCH_SIZE) {
    const chunk = paths.slice(i, i + STORAGE_REMOVE_BATCH_SIZE);
    const { error } = await supabase.storage.from(bucket).remove(chunk);
    if (error) {
      logSafeError(`[db:clean-test-data] Gagal menghapus batch objek di ${bucket}:`, error);
      failedCount += chunk.length;
    } else {
      deletedCount += chunk.length;
    }
  }

  return { deletedCount, failedCount };
}

async function captureDbSnapshot(client: postgres.Sql): Promise<DbSnapshot> {
  const [countsRow] = await client<
    Array<{
      tickets: number;
      loans: number;
      loan_items: number;
      ticket_events: number;
      telegram_notifications: number;
      link_clicks: number;
      rate_limits: number;
      inventory_total: number;
      inventory_active: number;
      inventory_inactive: number;
      settings_total: number;
      has_telegram_routing: boolean;
      admins_total: number;
      admins_active: number;
      links_total: number;
      link_daily_stats_total: number;
    }>
  >`
    select
      (select count(*)::int from public.tickets) as tickets,
      (select count(*)::int from public.loans) as loans,
      (select count(*)::int from public.loan_items) as loan_items,
      (select count(*)::int from public.ticket_events) as ticket_events,
      (select count(*)::int from public.telegram_notifications) as telegram_notifications,
      (select count(*)::int from public.link_clicks) as link_clicks,
      (select count(*)::int from public.rate_limits) as rate_limits,
      (select count(*)::int from public.inventory_items) as inventory_total,
      (select count(*)::int from public.inventory_items where active = true) as inventory_active,
      (select count(*)::int from public.inventory_items where active = false) as inventory_inactive,
      (select count(*)::int from public.settings) as settings_total,
      exists(select 1 from public.settings where key = 'telegram_routing') as has_telegram_routing,
      (select count(*)::int from public.admins) as admins_total,
      (select count(*)::int from public.admins where active = true) as admins_active,
      (select count(*)::int from public.links) as links_total,
      (select count(*)::int from public.link_daily_stats) as link_daily_stats_total
  `;

  const counterRows = await client<Array<{ service: string; prefix: string; last_number: number }>>`
    select service::text as service, prefix, last_number
    from public.ticket_counters
    order by prefix asc
  `;

  return {
    cleared: {
      tickets: Number(countsRow?.tickets ?? 0),
      loans: Number(countsRow?.loans ?? 0),
      loan_items: Number(countsRow?.loan_items ?? 0),
      ticket_events: Number(countsRow?.ticket_events ?? 0),
      telegram_notifications: Number(countsRow?.telegram_notifications ?? 0),
      link_clicks: Number(countsRow?.link_clicks ?? 0),
      rate_limits: Number(countsRow?.rate_limits ?? 0),
    },
    ticketCounters: counterRows.map((c) => ({
      service: c.service,
      prefix: c.prefix,
      lastNumber: Number(c.last_number),
    })),
    preserved: {
      inventoryItemsTotal: Number(countsRow?.inventory_total ?? 0),
      inventoryItemsActive: Number(countsRow?.inventory_active ?? 0),
      inventoryItemsInactive: Number(countsRow?.inventory_inactive ?? 0),
      settingsTotal: Number(countsRow?.settings_total ?? 0),
      hasTelegramRouting: Boolean(countsRow?.has_telegram_routing),
      adminsTotal: Number(countsRow?.admins_total ?? 0),
      adminsActive: Number(countsRow?.admins_active ?? 0),
      linksTotal: Number(countsRow?.links_total ?? 0),
      linkDailyStatsTotal: Number(countsRow?.link_daily_stats_total ?? 0),
    },
  };
}

function formatCounters(counters: DbSnapshot["ticketCounters"]): string {
  if (counters.length === 0) return "(kosong)";
  return counters.map((c) => `${c.prefix}:${c.lastNumber}`).join(", ");
}

function detectPreservedMismatch(before: DbSnapshot, after: DbSnapshot): string[] {
  const issues: string[] = [];
  if (before.preserved.inventoryItemsTotal !== after.preserved.inventoryItemsTotal) {
    issues.push(
      `inventory_items berubah (${before.preserved.inventoryItemsTotal} -> ${after.preserved.inventoryItemsTotal})`,
    );
  }
  if (before.preserved.inventoryItemsInactive !== after.preserved.inventoryItemsInactive) {
    issues.push(
      `inventory_items nonaktif berubah (${before.preserved.inventoryItemsInactive} -> ${after.preserved.inventoryItemsInactive})`,
    );
  }
  if (before.preserved.settingsTotal !== after.preserved.settingsTotal) {
    issues.push(
      `settings berubah (${before.preserved.settingsTotal} -> ${after.preserved.settingsTotal})`,
    );
  }
  if (before.preserved.hasTelegramRouting !== after.preserved.hasTelegramRouting) {
    issues.push("kunci settings.telegram_routing berubah");
  }
  if (before.preserved.adminsTotal !== after.preserved.adminsTotal) {
    issues.push(
      `admins berubah (${before.preserved.adminsTotal} -> ${after.preserved.adminsTotal})`,
    );
  }
  if (before.preserved.linksTotal !== after.preserved.linksTotal) {
    issues.push(`links berubah (${before.preserved.linksTotal} -> ${after.preserved.linksTotal})`);
  }
  if (before.preserved.linkDailyStatsTotal !== after.preserved.linkDailyStatsTotal) {
    issues.push(
      `link_daily_stats berubah (${before.preserved.linkDailyStatsTotal} -> ${after.preserved.linkDailyStatsTotal})`,
    );
  }
  return issues;
}

function printDryRunReport(
  log: (message: string) => void,
  target: DatabaseTargetInfo,
  before: DbSnapshot,
  proofObjectsCount: number,
): void {
  log(`Target database : ${target.display}`);
  log(`Project ref     : ${target.projectRef ?? "(tidak terdeteksi — mode --write akan ditolak)"}`);
  log("Mode            : DRY-RUN (tidak ada data yang dihapus atau diubah)");
  log("");
  log("Data yang akan DIHAPUS:");
  for (const tbl of CLEARED_TABLES) {
    log(`  - ${tbl.padEnd(24)} : ${before.cleared[tbl]} baris`);
  }
  log(`  - Storage ${PROOFS_BUCKET.padEnd(16)} : ${proofObjectsCount} objek`);
  log("");
  log("Counter yang akan DIRESET ke 0:");
  log(`  - ticket_counters          : ${formatCounters(before.ticketCounters)}`);
  log("");
  log("Data yang akan DIPERTAHANKAN (tidak disentuh):");
  log(
    `  - inventory_items          : ${before.preserved.inventoryItemsTotal} baris (${before.preserved.inventoryItemsActive} aktif, ${before.preserved.inventoryItemsInactive} nonaktif — barang nonaktif seperti Tripod tetap ada)`,
  );
  log(
    `  - settings                 : ${before.preserved.settingsTotal} baris (telegram_routing: ${before.preserved.hasTelegramRouting ? "ada" : "tidak ada"})`,
  );
  log(
    `  - admins                   : ${before.preserved.adminsTotal} baris (${before.preserved.adminsActive} aktif)`,
  );
  log(
    `  - links / link_daily_stats : ${before.preserved.linksTotal} / ${before.preserved.linkDailyStatsTotal} baris (shortlink uji dihapus lewat Admin Panel -> Shortener)`,
  );
  log("");
  if (target.projectRef) {
    log("Untuk menjalankan penghapusan sesungguhnya:");
    log(
      `  npm run db:clean-test-data -- --write --confirm-host=${target.host} --confirm-ref=${target.projectRef}`,
    );
  } else {
    log(
      "Mode --write ditolak karena project ref tidak dapat ditentukan dari DATABASE_URL (gunakan URI pooler 'postgres.<ref>' atau koneksi langsung 'db.<ref>.supabase.co').",
    );
  }
}

function printBeforeAfterReport(
  log: (message: string) => void,
  target: DatabaseTargetInfo,
  result: CleanTestDataResult,
): void {
  const after = result.after!;
  log(`Target database : ${target.display}`);
  log(`Project ref     : ${target.projectRef ?? "-"}`);
  log("Mode            : WRITE (pembersihan selesai)");
  log("");
  log("Ringkasan Sebelum vs Sesudah:");
  for (const tbl of CLEARED_TABLES) {
    log(`  - ${tbl.padEnd(24)} : ${result.before.cleared[tbl]} -> ${after.cleared[tbl]} baris`);
  }
  log(
    `  - Storage ${PROOFS_BUCKET.padEnd(16)} : ${result.proofObjectsBefore} -> ${result.proofObjectsAfter} objek (terhapus: ${result.proofObjectsDeleted}, gagal: ${result.proofObjectsFailed})`,
  );
  log(
    `  - ticket_counters          : ${formatCounters(result.before.ticketCounters)} -> ${formatCounters(after.ticketCounters)}`,
  );
  log("");
  log("Data yang Dipertahankan (Sebelum -> Sesudah):");
  log(
    `  - inventory_items          : ${result.before.preserved.inventoryItemsTotal} (${result.before.preserved.inventoryItemsActive} aktif, ${result.before.preserved.inventoryItemsInactive} nonaktif) -> ${after.preserved.inventoryItemsTotal} (${after.preserved.inventoryItemsActive} aktif, ${after.preserved.inventoryItemsInactive} nonaktif)`,
  );
  log(
    `  - settings                 : ${result.before.preserved.settingsTotal} -> ${after.preserved.settingsTotal} baris (telegram_routing: ${after.preserved.hasTelegramRouting ? "ada" : "tidak ada"})`,
  );
  log(
    `  - admins                   : ${result.before.preserved.adminsTotal} (${result.before.preserved.adminsActive} aktif) -> ${after.preserved.adminsTotal} (${after.preserved.adminsActive} aktif)`,
  );
  log(
    `  - links / link_daily_stats : ${result.before.preserved.linksTotal} / ${result.before.preserved.linkDailyStatsTotal} -> ${after.preserved.linksTotal} / ${after.preserved.linkDailyStatsTotal} baris`,
  );
}

export async function cleanTestData(options: CleanTestDataOptions): Promise<CleanTestDataResult> {
  const log = options.log ?? ((msg: string) => console.log(msg));
  const target = parseDatabaseTarget(options.databaseUrl);

  if (options.directUrl) {
    try {
      const directTarget = parseDatabaseTarget(options.directUrl);
      if (directTarget.host !== target.host) {
        log(
          `PERINGATAN: Host DIRECT_URL (${directTarget.display}) berbeda dari host DATABASE_URL (${target.display}). Pembersihan menggunakan DATABASE_URL.`,
        );
      }
    } catch {
      // Ignore malformed optional DIRECT_URL here; db:verify will validate it if needed.
    }
  }

  if (options.write) {
    assertWriteHostConfirmation(target, options.confirmHost, options.confirmRef);
  }

  const supabaseUrl = options.supabaseUrl?.trim();
  const serviceRoleKey = options.serviceRoleKey?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib disetel untuk membaca/membersihkan objek Storage bucket inventory-proofs.",
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const client = postgres(options.databaseUrl, {
    prepare: false,
    max: 1,
    connect_timeout: 15,
    onnotice: () => {},
  });

  try {
    // 1. Read DB & Storage BEFORE touching anything (aborts cleanly if Storage listing fails).
    const before = await captureDbSnapshot(client);
    const proofPaths = await listAllProofObjects(supabase, PROOFS_BUCKET);

    if (!options.write) {
      printDryRunReport(log, target, before, proofPaths.length);
      return {
        mode: "dry-run",
        target,
        before,
        after: null,
        proofObjectsBefore: proofPaths.length,
        proofObjectsDeleted: 0,
        proofObjectsFailed: 0,
        proofObjectsAfter: null,
        preservedMismatch: [],
      };
    }

    // 2. Delete test data & reset ticket_counters atomically (never touches inventory_items, settings, admins, links).
    await client.begin(async (tx) => {
      await tx`delete from public.loan_items`;
      await tx`delete from public.loans`;
      await tx`delete from public.ticket_events`;
      await tx`delete from public.telegram_notifications`;
      await tx`delete from public.tickets`;
      await tx`delete from public.link_clicks`;
      await tx`delete from public.rate_limits`;
      await tx`update public.ticket_counters set last_number = 0, updated_at = now()`;
    });

    // 3. Remove all objects from `inventory-proofs` in batches of 100.
    const removal = await removeProofObjects(supabase, proofPaths, PROOFS_BUCKET);

    // 4. Re-read DB & Storage AFTER cleanup for verified summary.
    const after = await captureDbSnapshot(client);
    const remainingProofPaths = await listAllProofObjects(supabase, PROOFS_BUCKET);
    const preservedMismatch = detectPreservedMismatch(before, after);

    const result: CleanTestDataResult = {
      mode: "write",
      target,
      before,
      after,
      proofObjectsBefore: proofPaths.length,
      proofObjectsDeleted: removal.deletedCount,
      proofObjectsFailed: removal.failedCount,
      proofObjectsAfter: remainingProofPaths.length,
      preservedMismatch,
    };

    printBeforeAfterReport(log, target, result);
    return result;
  } finally {
    await client.end({ timeout: 3 });
  }
}

function runDbVerify(): number {
  console.log("");
  console.log("Menjalankan npm run db:verify...");
  const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
  const res = spawnSync(npmBin, ["run", "db:verify"], {
    cwd: process.cwd(),
    stdio: "inherit",
    shell: process.platform === "win32",
    env: process.env,
  });
  return res.status ?? 1;
}

async function main(): Promise<void> {
  config({ path: ".env.local" });
  config({ path: ".env" });

  const args = parseCleanTestDataArgs(process.argv.slice(2));
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL belum disetel.");
  }

  const result = await cleanTestData({
    databaseUrl,
    directUrl: process.env.DIRECT_URL?.trim() ?? null,
    write: args.write,
    confirmHost: args.confirmHost,
    confirmRef: args.confirmRef,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? null,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? null,
  });

  if (result.mode === "write") {
    const verifyExit = runDbVerify();
    if (result.preservedMismatch.length > 0) {
      console.error(
        `PERINGATAN: Tabel yang seharusnya utuh berubah: ${result.preservedMismatch.join("; ")}`,
      );
      process.exit(1);
    }
    if (result.proofObjectsFailed > 0 || (result.proofObjectsAfter ?? 0) > 0) {
      console.error(
        `PERINGATAN: Sebagian objek Storage di ${PROOFS_BUCKET} gagal dihapus (tersisa: ${result.proofObjectsAfter ?? "tidak diketahui"}).`,
      );
      process.exit(1);
    }
    if (verifyExit !== 0) {
      process.exit(verifyExit);
    }
  }
}

const isDirectCli =
  typeof process.argv[1] === "string" && /clean-test-data\.(ts|js|mjs|cjs)$/.test(process.argv[1]);

if (isDirectCli) {
  main().catch((err) => {
    logSafeError("[db:clean-test-data] Gagal:", err);
    process.exit(1);
  });
}
