import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  inventoryItems,
  linkClicks,
  linkDailyStats,
  loans,
  rateLimits,
  telegramNotifications,
  ticketEvents,
  tickets,
} from "@/db/schema";
import { logSafeError } from "@/lib/safe-log";
import { getSettingValue, setSettingValue } from "@/lib/settings";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServiceFormConfig } from "@/modules/forms/registry";
import { getPiiFieldNames, getTodayWibDateString } from "@/modules/forms/validators";
import { CATALOG_BUCKET, PROOFS_BUCKET } from "@/modules/inventory/storage";
import { TERMINAL_TICKET_STATUSES } from "@/modules/tickets/status";
import type { ServiceType } from "@/types";

export interface RetentionPolicy {
  ticketRetentionDays: number;
  contactAnonymizeAfterDays: number;
  returnPhotoRetentionDays: number;
  rawClickRetentionDays: number;
  /** Safe-by-default switch: when true, cron retention & Storage reconciliation report only without modifying data. */
  dryRunOnly: boolean;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  ticketRetentionDays: 730,
  contactAnonymizeAfterDays: 180,
  returnPhotoRetentionDays: 90,
  rawClickRetentionDays: 365,
  dryRunOnly: true,
};

/**
 * Optional environment hard-lock (`RETENTION_DRY_RUN_ONLY=true`) that forces dry-run-only mode
 * regardless of the Admin Panel setting toggle.
 */
export function isEnvRetentionDryRunOnlyLocked(): boolean {
  const raw = process.env.RETENTION_DRY_RUN_ONLY?.trim().toLowerCase();
  return raw === "true" || raw === "1";
}

const FALLBACK_PII_KEYS = [
  "namaPj",
  "nrpPj",
  "kontakPj",
  "namaKetupel",
  "nrpKetupel",
  "borrowerName",
  "borrowerContact",
  "penanggungJawab",
  "ketuaPelaksana",
  "contactPerson",
  "ditujukanUntuk",
  "keteranganTambahan",
  "referensiDesain",
  "caption",
  "linkDesain",
  "note",
] as const;

export async function getRetentionPolicy(): Promise<RetentionPolicy> {
  const raw = await getSettingValue<Partial<RetentionPolicy>>(
    "retention_policy",
    DEFAULT_RETENTION_POLICY,
  );
  const contactAnonymizeAfterDays =
    typeof raw?.contactAnonymizeAfterDays === "number" && raw.contactAnonymizeAfterDays >= 7
      ? raw.contactAnonymizeAfterDays
      : DEFAULT_RETENTION_POLICY.contactAnonymizeAfterDays;
  const returnPhotoRetentionDays =
    typeof raw?.returnPhotoRetentionDays === "number" && raw.returnPhotoRetentionDays >= 7
      ? raw.returnPhotoRetentionDays
      : DEFAULT_RETENTION_POLICY.returnPhotoRetentionDays;
  const rawTicketDays =
    typeof raw?.ticketRetentionDays === "number" && raw.ticketRetentionDays >= 30
      ? raw.ticketRetentionDays
      : DEFAULT_RETENTION_POLICY.ticketRetentionDays;
  // D6 / F-06 defensive invariant: ticket retention may never be shorter than contact or photo retention
  const ticketRetentionDays = Math.max(
    rawTicketDays,
    contactAnonymizeAfterDays,
    returnPhotoRetentionDays,
  );
  const rawClickRetentionDays =
    typeof raw?.rawClickRetentionDays === "number" && raw.rawClickRetentionDays >= 30
      ? raw.rawClickRetentionDays
      : DEFAULT_RETENTION_POLICY.rawClickRetentionDays;
  const dryRunOnly =
    typeof raw?.dryRunOnly === "boolean" ? raw.dryRunOnly : DEFAULT_RETENTION_POLICY.dryRunOnly;

  return {
    ticketRetentionDays,
    contactAnonymizeAfterDays,
    returnPhotoRetentionDays,
    rawClickRetentionDays,
    dryRunOnly,
  };
}

/**
 * Strips all explicitly tagged `isPii: true` fields (plus known fallback keys) from a ticket's
 * JSONB payload while keeping operational non-PII metadata intact for historical reporting (DEC-009).
 */
export function stripPiiFromPayload(
  service: ServiceType,
  payload: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  if (!payload || typeof payload !== "object") return {};

  const piiKeys = new Set<string>(FALLBACK_PII_KEYS);
  if (service !== "inventaris") {
    const config = getServiceFormConfig(service);
    if (config) {
      for (const key of getPiiFieldNames(config)) {
        piiKeys.add(key);
      }
    }
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (piiKeys.has(key)) continue;
    sanitized[key] = value;
  }
  return sanitized;
}

const ANONYMIZED_TELEGRAM_HTML = "[ANONYMIZED]";
const ANONYMIZED_INTERNAL_NOTE = "[Catatan dianonimkan]";
const NEUTRAL_REQUESTER_RETURN_NOTE = "Barang telah dikembalikan beserta foto bukti.";
const ANONYMIZED_INVENTORY_STATUS_NOTE = "[Catatan status inventaris dianonimkan]";

export interface RetentionRunSummary {
  dryRun: boolean;
  dryRunOnlyEnforced: boolean;
  policy: RetentionPolicy;
  anonymizedTickets: number;
  anonymizedTicketEvents: number;
  anonymizedTelegramNotifications: number;
  purgedTelegramNotifications: number;
  deletedReturnPhotos: number;
  reconciledOrphanPhotos: number;
  orphanStorageObjects: string[];
  reconciliationNotices: string[];
  rolledUpClicks: number;
  purgedTickets: number;
  purgedRateLimits: number;
}

export interface RetentionLastReport {
  ranAt: string;
  source: "cron" | "admin" | "internal";
  dryRun: boolean;
  dryRunOnlyEnforced: boolean;
  anonymizedTickets: number;
  anonymizedTicketEvents?: number;
  anonymizedTelegramNotifications: number;
  purgedTelegramNotifications: number;
  deletedReturnPhotos: number;
  reconciledOrphanPhotos: number;
  orphanStorageObjectsSample: string[];
  reconciliationNotices?: string[];
  rolledUpClicks: number;
  purgedTickets: number;
  purgedRateLimits: number;
}

export const RETENTION_LAST_REPORT_SETTING_KEY = "retention_last_report";

export async function getLastRetentionReport(): Promise<RetentionLastReport | null> {
  const raw = await getSettingValue<RetentionLastReport | null>(
    RETENTION_LAST_REPORT_SETTING_KEY,
    null,
  );
  if (!raw || typeof raw !== "object" || typeof raw.ranAt !== "string") {
    return null;
  }
  return raw;
}

function buildRetentionLastReport(
  summary: RetentionRunSummary,
  source: "cron" | "admin" | "internal",
): RetentionLastReport {
  return {
    ranAt: new Date().toISOString(),
    source,
    dryRun: summary.dryRun,
    dryRunOnlyEnforced: summary.dryRunOnlyEnforced,
    anonymizedTickets: summary.anonymizedTickets,
    anonymizedTicketEvents: summary.anonymizedTicketEvents,
    anonymizedTelegramNotifications: summary.anonymizedTelegramNotifications,
    purgedTelegramNotifications: summary.purgedTelegramNotifications,
    deletedReturnPhotos: summary.deletedReturnPhotos,
    reconciledOrphanPhotos: summary.reconciledOrphanPhotos,
    orphanStorageObjectsSample: summary.orphanStorageObjects.slice(0, 20),
    reconciliationNotices: summary.reconciliationNotices,
    rolledUpClicks: summary.rolledUpClicks,
    purgedTickets: summary.purgedTickets,
    purgedRateLimits: summary.purgedRateLimits,
  };
}

export const ORPHAN_STORAGE_MIN_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours (F-12 safeguard a)
export const MAX_ORPHAN_DELETE_PER_RUN = 100; // Batch cap per execution (F-12 safeguard c)
const STORAGE_LIST_PAGE_SIZE = 500;
const STORAGE_LIST_MAX_PAGES = 50; // Up to 25,000 objects per bucket

export interface StorageReconciliationResult {
  reconciledOrphanPhotos: number;
  orphanStorageObjects: string[];
  reconciliationNotices: string[];
}

export interface StorageReconciliationOptions {
  dryRun?: boolean;
  /** Optional override for deterministic DB-failure testing (F-12 safeguard b). */
  fetchProofReferences?: () => Promise<string[]>;
  /** Optional override for deterministic DB-failure testing (F-12 safeguard b). */
  fetchCatalogReferences?: () => Promise<string[]>;
}

function normalizeListedPath(prefix: string, name: string): string {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");
  const cleanName = name.replace(/^\/+/, "");
  if (!cleanPrefix) return cleanName;
  return cleanName.startsWith(`${cleanPrefix}/`) ? cleanName : `${cleanPrefix}/${cleanName}`;
}

function isStorageEntryOlderThanCutoff(
  entry: { created_at?: string | null; updated_at?: string | null },
  cutoffMs: number,
): boolean {
  const rawTimestamp = entry.created_at ?? entry.updated_at;
  if (!rawTimestamp) return false;
  const parsed = Date.parse(rawTimestamp);
  if (Number.isNaN(parsed)) return false;
  return parsed <= cutoffMs;
}

/**
 * Reconciles Supabase Storage buckets (`inventory-proofs` & `inventory-catalog`) against DB rows
 * (`loans.return_photo_path` & `inventory_items.photo_path`) with 3 mandatory safeguards (F-12):
 * (a) Only objects strictly older than 24 hours are eligible (protects in-flight uploads).
 * (b) Aborts per bucket if the DB reference query fails OR returns 0 references while the bucket
 *     contains objects (circuit breaker against wiping Storage on empty/misconfigured DB).
 * (c) Caps deletions at 100 objects per execution; remaining orphans are cleaned in subsequent runs.
 */
export async function reconcileOrphanStorageObjects(
  options?: StorageReconciliationOptions,
): Promise<StorageReconciliationResult> {
  const policy = await getRetentionPolicy();
  const dryRunOnlyEnforced = policy.dryRunOnly || isEnvRetentionDryRunOnlyLocked();
  const dryRun = Boolean(options?.dryRun) || dryRunOnlyEnforced;
  const db = getDb();
  const ageCutoffMs = Date.now() - ORPHAN_STORAGE_MIN_AGE_MS;

  const fetchProofs =
    options?.fetchProofReferences ??
    (async () => {
      const rows = await db
        .select({ path: loans.returnPhotoPath })
        .from(loans)
        .where(isNotNull(loans.returnPhotoPath));
      return rows.map((r) => r.path).filter((p): p is string => Boolean(p));
    });

  const fetchCatalog =
    options?.fetchCatalogReferences ??
    (async () => {
      const rows = await db
        .select({ path: inventoryItems.photoPath })
        .from(inventoryItems)
        .where(isNotNull(inventoryItems.photoPath));
      return rows.map((r) => r.path).filter((p): p is string => Boolean(p));
    });

  try {
    const supabase = createSupabaseAdminClient();
    const candidates: Array<{ bucket: string; path: string }> = [];
    const reconciliationNotices: string[] = [];

    type ListedStorageEntry = {
      name: string;
      created_at?: string | null;
      updated_at?: string | null;
    };

    async function listAllBucketEntries(
      bucket: string,
      prefix: string,
    ): Promise<ListedStorageEntry[] | null> {
      const collected: ListedStorageEntry[] = [];
      for (let page = 0; page < STORAGE_LIST_MAX_PAGES; page++) {
        const offset = page * STORAGE_LIST_PAGE_SIZE;
        const { data, error } = await supabase.storage
          .from(bucket)
          .list(prefix, { limit: STORAGE_LIST_PAGE_SIZE, offset });
        if (error || !Array.isArray(data)) {
          logSafeError(
            `[retention/reconcile] Failed listing ${bucket}/${prefix}:`,
            error ?? "null",
          );
          return null;
        }
        const validPage = data.filter(
          (e) => Boolean(e?.name) && e.name !== ".emptyFolderPlaceholder",
        );
        collected.push(...validPage);
        if (data.length < STORAGE_LIST_PAGE_SIZE) {
          break;
        }
      }
      return collected;
    }

    // 1. Reconcile `inventory-proofs` (`proofs/` prefix)
    let proofRefs: Set<string> | null = null;
    try {
      proofRefs = new Set(await fetchProofs());
    } catch (dbErr) {
      logSafeError(
        "[retention/reconcile] Aborting proofs reconciliation — DB query failed:",
        dbErr,
      );
    }

    if (proofRefs !== null) {
      const validEntries = await listAllBucketEntries(PROOFS_BUCKET, "proofs");

      if (validEntries !== null) {
        // Safeguard (b): report-only (never delete) when DB reference set is empty while bucket has objects (NEW-12)
        if (validEntries.length > 0 && proofRefs.size === 0) {
          const olderCount = validEntries.filter((e) =>
            isStorageEntryOlderThanCutoff(e, ageCutoffMs),
          ).length;
          const notice = `Bucket ${PROOFS_BUCKET} berisi ${validEntries.length} objek (${olderCount} berumur >24 jam), tetapi referensi di database kosong (0 baris). Tidak ada objek yang dihapus otomatis — periksa atau bersihkan secara manual bila memang sisa data lama.`;
          reconciliationNotices.push(notice);
          console.warn(
            "[retention/reconcile] Report-only for proofs: DB reference set is empty while bucket has objects.",
          );
        } else {
          for (const entry of validEntries) {
            const fullPath = normalizeListedPath("proofs", entry.name);
            if (!proofRefs.has(fullPath) && isStorageEntryOlderThanCutoff(entry, ageCutoffMs)) {
              candidates.push({ bucket: PROOFS_BUCKET, path: fullPath });
            }
          }
        }
      }
    }

    // 2. Reconcile `inventory-catalog` (`items/` prefix)
    let catalogRefs: Set<string> | null = null;
    try {
      catalogRefs = new Set(await fetchCatalog());
    } catch (dbErr) {
      logSafeError(
        "[retention/reconcile] Aborting catalog reconciliation — DB query failed:",
        dbErr,
      );
    }

    if (catalogRefs !== null) {
      const validEntries = await listAllBucketEntries(CATALOG_BUCKET, "items");

      if (validEntries !== null) {
        // Safeguard (b): report-only (never delete) when DB reference set is empty while bucket has objects (NEW-12)
        if (validEntries.length > 0 && catalogRefs.size === 0) {
          const olderCount = validEntries.filter((e) =>
            isStorageEntryOlderThanCutoff(e, ageCutoffMs),
          ).length;
          const notice = `Bucket ${CATALOG_BUCKET} berisi ${validEntries.length} objek (${olderCount} berumur >24 jam), tetapi referensi di database kosong (0 baris). Tidak ada objek yang dihapus otomatis — periksa atau bersihkan secara manual bila memang sisa data lama.`;
          reconciliationNotices.push(notice);
          console.warn(
            "[retention/reconcile] Report-only for catalog: DB reference set is empty while bucket has objects.",
          );
        } else {
          for (const entry of validEntries) {
            const fullPath = normalizeListedPath("items", entry.name);
            if (!catalogRefs.has(fullPath) && isStorageEntryOlderThanCutoff(entry, ageCutoffMs)) {
              candidates.push({ bucket: CATALOG_BUCKET, path: fullPath });
            }
          }
        }
      }
    }

    // Safeguard (c): deterministic sort & cap at MAX_ORPHAN_DELETE_PER_RUN (100) objects per run
    candidates.sort((a, b) => `${a.bucket}/${a.path}`.localeCompare(`${b.bucket}/${b.path}`));
    const batch = candidates.slice(0, MAX_ORPHAN_DELETE_PER_RUN);
    const orphanStorageObjects = batch.map((c) => `${c.bucket}/${c.path}`);

    if (dryRun || batch.length === 0) {
      return {
        reconciledOrphanPhotos: batch.length,
        orphanStorageObjects,
        reconciliationNotices,
      };
    }

    const orphanProofPaths = batch.filter((c) => c.bucket === PROOFS_BUCKET).map((c) => c.path);
    const orphanCatalogPaths = batch.filter((c) => c.bucket === CATALOG_BUCKET).map((c) => c.path);

    let deletedCount = 0;
    if (orphanProofPaths.length > 0) {
      const { error } = await supabase.storage.from(PROOFS_BUCKET).remove(orphanProofPaths);
      if (!error) {
        deletedCount += orphanProofPaths.length;
      } else {
        logSafeError("[retention/reconcile] Failed removing orphan proofs:", error);
      }
    }
    if (orphanCatalogPaths.length > 0) {
      const { error } = await supabase.storage.from(CATALOG_BUCKET).remove(orphanCatalogPaths);
      if (!error) {
        deletedCount += orphanCatalogPaths.length;
      } else {
        logSafeError("[retention/reconcile] Failed removing orphan catalog photos:", error);
      }
    }

    return {
      reconciledOrphanPhotos: deletedCount,
      orphanStorageObjects,
      reconciliationNotices,
    };
  } catch (err) {
    logSafeError("[retention/reconcile] Storage reconciliation skipped:", err);
    return { reconciledOrphanPhotos: 0, orphanStorageObjects: [], reconciliationNotices: [] };
  }
}

export interface RetentionRunOptions {
  dryRun?: boolean;
  source?: "cron" | "admin" | "internal";
  persistReport?: boolean;
}

function computeMidnightWibCutoff(daysAgo: number): Date {
  const todayWib = getTodayWibDateString();
  const cutoffDateWib = new Date(Date.parse(`${todayWib}T00:00:00Z`) - daysAgo * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return new Date(`${cutoffDateWib}T00:00:00+07:00`);
}

function parseCountMap(raw: unknown): Record<string, number> {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) {
      result[k] = Math.trunc(n);
    }
  }
  return result;
}

function mergeCountMaps(
  base: Record<string, number> | null | undefined,
  incoming: Record<string, number>,
): Record<string, number> {
  const merged: Record<string, number> = { ...(base ?? {}) };
  for (const [k, v] of Object.entries(incoming)) {
    merged[k] = (merged[k] ?? 0) + v;
  }
  return merged;
}

/**
 * Executes (or simulates via `dryRun: true`) the daily automated data-retention pipeline
 * per PRD Section 13, DEC-009, and DEC-021:
 * 1. Anonymize personal contact info on terminal completed tickets (> contactAnonymizeAfterDays, unless retainPermanently).
 * 2. Delete private return proof photos (> returnPhotoRetentionDays, unless linked ticket has retainPermanently).
 * 3. Roll up raw shortlink clicks (> rawClickRetentionDays) into `link_daily_stats` and delete raw rows.
 * 4. Purge expired terminal tickets (> ticketRetentionDays, unless retainPermanently).
 * 5. Clean up expired `rate_limits` buckets.
 */
export async function runDataRetentionCleanup(
  options?: RetentionRunOptions,
): Promise<RetentionRunSummary> {
  const db = getDb();
  const policy = await getRetentionPolicy();
  const dryRunOnlyEnforced = policy.dryRunOnly || isEnvRetentionDryRunOnlyLocked();
  const dryRun = Boolean(options?.dryRun) || dryRunOnlyEnforced;
  const now = Date.now();

  const anonymizeCutoff = new Date(now - policy.contactAnonymizeAfterDays * 86_400_000);
  const telegramPurgeCutoff = new Date(
    now - Math.min(policy.contactAnonymizeAfterDays, 180) * 86_400_000,
  );
  const photoCutoff = new Date(now - policy.returnPhotoRetentionDays * 86_400_000);
  // F-40: Align click rollup strictly to midnight WIB (00:00:00+07:00) so a WIB calendar day
  // is never split mid-day across two runs (preventing `unique_visitors` double-counting).
  const clickCutoff = computeMidnightWibCutoff(policy.rawClickRetentionDays);
  const ticketCutoff = new Date(now - policy.ticketRetentionDays * 86_400_000);

  // 1. Anonymize PII strictly on terminal completed tickets + linked loans (DEC-021: skips reopened `diproses`)
  const ticketsToAnonymize = await db
    .select({
      id: tickets.id,
      service: tickets.service,
      payload: tickets.payload,
    })
    .from(tickets)
    .where(
      and(
        inArray(tickets.status, [...TERMINAL_TICKET_STATUSES]),
        eq(tickets.retainPermanently, false),
        isNull(tickets.contactAnonymizedAt),
        isNotNull(tickets.completedAt),
        lt(tickets.completedAt, anonymizeCutoff),
      ),
    )
    .limit(200);

  let anonymizedTickets = 0;
  const newlyAnonymizedIds = ticketsToAnonymize.map((r) => r.id);
  if (dryRun) {
    anonymizedTickets = ticketsToAnonymize.length;
  } else {
    for (const row of ticketsToAnonymize) {
      const cleanPayload = stripPiiFromPayload(row.service, row.payload);
      await db.transaction(async (tx) => {
        await tx
          .update(tickets)
          .set({
            requesterName: null,
            requesterContact: null,
            payload: cleanPayload,
            contactAnonymizedAt: sql`now()`,
            updatedAt: sql`now()`,
          })
          .where(eq(tickets.id, row.id));

        await tx
          .update(loans)
          .set({
            borrowerName: null,
            borrowerContact: null,
            note: null,
            returnConditionNote: null,
            updatedAt: sql`now()`,
          })
          .where(eq(loans.ticketId, row.id));
      });
      anonymizedTickets += 1;
    }
  }

  // 1a. NEW-03 / D8 & D9 (Option 1A): Anonymize free-text `ticket_events.note` belonging to
  //     anonymized tickets (`retain_permanently = false`):
  //     (i)   `type = 'internal_note'` (except token-rotation audit logs) -> `[Catatan dianonimkan]`
  //     (ii)  `actor_type = 'requester'` & `type <> 'created'` (legacy returnConditionNote copies) -> neutral text
  //     (iii) `status_changed` on `inventaris` by `admin` with non-standard custom note -> `[Catatan status inventaris dianonimkan]`
  const ticketIsAnonymizedSql =
    dryRun && newlyAnonymizedIds.length > 0
      ? sql`(
          exists (
            select 1 from public.tickets t
            where t.id = ${ticketEvents.ticketId}
              and t.retain_permanently = false
              and t.contact_anonymized_at is not null
          )
          or ${inArray(ticketEvents.ticketId, newlyAnonymizedIds)}
        )`
      : sql`exists (
          select 1 from public.tickets t
          where t.id = ${ticketEvents.ticketId}
            and t.retain_permanently = false
            and t.contact_anonymized_at is not null
        )`;

  const invTicketIsAnonymizedSql =
    dryRun && newlyAnonymizedIds.length > 0
      ? sql`exists (
          select 1 from public.tickets t
          where t.id = ${ticketEvents.ticketId}
            and t.service = 'inventaris'
            and t.retain_permanently = false
            and (t.contact_anonymized_at is not null or ${inArray(ticketEvents.ticketId, newlyAnonymizedIds)})
        )`
      : sql`exists (
          select 1 from public.tickets t
          where t.id = ${ticketEvents.ticketId}
            and t.service = 'inventaris'
            and t.retain_permanently = false
            and t.contact_anonymized_at is not null
        )`;

  const internalNoteEventWhere = and(
    ticketIsAnonymizedSql,
    eq(ticketEvents.type, "internal_note"),
    isNotNull(ticketEvents.note),
    sql`${ticketEvents.note} <> ${ANONYMIZED_INTERNAL_NOTE}`,
    sql`${ticketEvents.note} not like 'Tautan lacak publik diperbarui oleh %'`,
  );

  const requesterReturnEventWhere = and(
    ticketIsAnonymizedSql,
    eq(ticketEvents.actorType, "requester"),
    sql`${ticketEvents.type} <> 'created'`,
    sql`${ticketEvents.note} is distinct from ${NEUTRAL_REQUESTER_RETURN_NOTE}`,
  );

  const inventoryAdminCustomStatusWhere = and(
    invTicketIsAnonymizedSql,
    eq(ticketEvents.type, "status_changed"),
    eq(ticketEvents.actorType, "admin"),
    isNotNull(ticketEvents.note),
    sql`${ticketEvents.note} <> ${ANONYMIZED_INVENTORY_STATUS_NOTE}`,
    sql`${ticketEvents.note} not like 'Status diubah menjadi %'`,
    sql`${ticketEvents.note} not like 'Peminjaman disetujui oleh %'`,
    sql`${ticketEvents.note} not like 'Pengembalian dikonfirmasi oleh %'`,
    sql`${ticketEvents.note} not like 'Peminjaman dibatalkan oleh %'`,
  );

  let anonymizedTicketEvents = 0;
  if (dryRun) {
    const [cInternal, cReq, cInvAdmin] = await Promise.all([
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(ticketEvents)
        .where(internalNoteEventWhere),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(ticketEvents)
        .where(requesterReturnEventWhere),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(ticketEvents)
        .where(inventoryAdminCustomStatusWhere),
    ]);
    anonymizedTicketEvents =
      Number(cInternal[0]?.total ?? 0) +
      Number(cReq[0]?.total ?? 0) +
      Number(cInvAdmin[0]?.total ?? 0);
  } else {
    const [uInternal, uReq, uInvAdmin] = await Promise.all([
      db
        .update(ticketEvents)
        .set({ note: ANONYMIZED_INTERNAL_NOTE })
        .where(internalNoteEventWhere)
        .returning({ id: ticketEvents.id }),
      db
        .update(ticketEvents)
        .set({ note: NEUTRAL_REQUESTER_RETURN_NOTE })
        .where(requesterReturnEventWhere)
        .returning({ id: ticketEvents.id }),
      db
        .update(ticketEvents)
        .set({ note: ANONYMIZED_INVENTORY_STATUS_NOTE })
        .where(inventoryAdminCustomStatusWhere)
        .returning({ id: ticketEvents.id }),
    ]);
    anonymizedTicketEvents = uInternal.length + uReq.length + uInvAdmin.length;
  }

  // 1b. F-10: Anonymize `payload_html` and clear `reply_markup` on `telegram_notifications`
  //     linked to any ticket whose contact info has been (or is being) anonymized.
  const telegramAnonCondition = and(
    sql`(${telegramNotifications.payloadHtml} <> ${ANONYMIZED_TELEGRAM_HTML} or ${telegramNotifications.replyMarkup} is not null)`,
    dryRun && newlyAnonymizedIds.length > 0
      ? sql`(
          exists (
            select 1 from public.tickets t
            where t.id = ${telegramNotifications.ticketId}
              and t.contact_anonymized_at is not null
          )
          or ${inArray(telegramNotifications.ticketId, newlyAnonymizedIds)}
        )`
      : sql`exists (
          select 1 from public.tickets t
          where t.id = ${telegramNotifications.ticketId}
            and t.contact_anonymized_at is not null
        )`,
  );

  let anonymizedTelegramNotifications = 0;
  if (dryRun) {
    const [tgAnonCount] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(telegramNotifications)
      .where(telegramAnonCondition);
    anonymizedTelegramNotifications = Number(tgAnonCount?.total ?? 0);
  } else {
    const updatedNotifs = await db
      .update(telegramNotifications)
      .set({
        payloadHtml: ANONYMIZED_TELEGRAM_HTML,
        replyMarkup: null,
        updatedAt: sql`now()`,
      })
      .where(telegramAnonCondition)
      .returning({ id: telegramNotifications.id });
    anonymizedTelegramNotifications = updatedNotifs.length;
  }

  // 1c. F-10: Purge `sent`/`failed` rows in `telegram_notifications` (including `overdue_reminder`
  //     with `ticket_id IS NULL`) older than 180 days (or `contactAnonymizeAfterDays` if shorter).
  const telegramPurgeWhere = and(
    inArray(telegramNotifications.status, ["sent", "failed"]),
    sql`coalesce(${telegramNotifications.sentAt}, ${telegramNotifications.createdAt}) < ${telegramPurgeCutoff.toISOString()}::timestamptz`,
    sql`(${telegramNotifications.ticketId} is null or exists (
      select 1 from public.tickets t
      where t.id = ${telegramNotifications.ticketId}
        and t.retain_permanently = false
    ))`,
  );

  let purgedTelegramNotifications = 0;
  if (dryRun) {
    const [tgPurgeCount] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(telegramNotifications)
      .where(telegramPurgeWhere);
    purgedTelegramNotifications = Number(tgPurgeCount?.total ?? 0);
  } else {
    const deletedNotifs = await db
      .delete(telegramNotifications)
      .where(telegramPurgeWhere)
      .returning({ id: telegramNotifications.id });
    purgedTelegramNotifications = deletedNotifs.length;
  }

  // 2. Delete private return proof photos older than retention policy strictly on terminal tickets (DEC-021)
  const loansWithOldPhotos = await db
    .select({
      loanId: loans.id,
      returnPhotoPath: loans.returnPhotoPath,
    })
    .from(loans)
    .innerJoin(tickets, eq(loans.ticketId, tickets.id))
    .where(
      and(
        inArray(tickets.status, [...TERMINAL_TICKET_STATUSES]),
        eq(loans.status, "returned"),
        eq(tickets.retainPermanently, false),
        isNotNull(loans.returnPhotoPath),
        isNull(loans.returnPhotoDeletedAt),
        isNotNull(loans.returnedAt),
        lt(loans.returnedAt, photoCutoff),
      ),
    )
    .limit(100);

  let deletedReturnPhotos = 0;
  if (dryRun) {
    deletedReturnPhotos = loansWithOldPhotos.length;
  } else if (loansWithOldPhotos.length > 0) {
    const paths = loansWithOldPhotos
      .map((r) => r.returnPhotoPath)
      .filter((p): p is string => Boolean(p));

    if (paths.length > 0) {
      const supabase = createSupabaseAdminClient();
      const { error } = await supabase.storage.from(PROOFS_BUCKET).remove(paths);
      if (!error) {
        await db
          .update(loans)
          .set({
            returnPhotoPath: null,
            returnPhotoDeletedAt: sql`now()`,
            updatedAt: sql`now()`,
          })
          .where(
            inArray(
              loans.id,
              loansWithOldPhotos.map((r) => r.loanId),
            ),
          );
        deletedReturnPhotos = loansWithOldPhotos.length;
      } else {
        logSafeError("[retention] Failed deleting old return photos:", error);
      }
    }
  }

  // 3. F-40: Roll up whole WIB days of raw shortlink clicks (< midnight WIB cutoff) into
  //    `link_daily_stats` including `device_breakdown` and `referrer_breakdown`.
  let rolledUpClicks = 0;
  if (dryRun) {
    const [clickCountRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(linkClicks)
      .where(lt(linkClicks.clickedAt, clickCutoff));
    rolledUpClicks = Number(clickCountRow?.total ?? 0);
  } else {
    rolledUpClicks = await db.transaction(async (tx) => {
      const clickCutoffIso = clickCutoff.toISOString();
      const grouped = await tx.execute(sql`
        with eligible as (
          select
            link_id,
            to_char((clicked_at at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD') as stat_date,
            coalesce(nullif(trim(device), ''), 'unknown') as device_key,
            coalesce(nullif(trim(referrer), ''), 'direct') as referrer_key,
            ip_hash
          from public.link_clicks
          where clicked_at < ${clickCutoffIso}::timestamptz
        ),
        totals as (
          select
            link_id,
            stat_date,
            count(*)::int as total_clicks,
            count(distinct ip_hash)::int as unique_visitors
          from eligible
          group by link_id, stat_date
        ),
        devices as (
          select
            link_id,
            stat_date,
            jsonb_object_agg(device_key, cnt) as device_breakdown
          from (
            select link_id, stat_date, device_key, count(*)::int as cnt
            from eligible
            group by link_id, stat_date, device_key
          ) d
          group by link_id, stat_date
        ),
        referrers as (
          select
            link_id,
            stat_date,
            jsonb_object_agg(referrer_key, cnt) as referrer_breakdown
          from (
            select link_id, stat_date, referrer_key, count(*)::int as cnt
            from eligible
            group by link_id, stat_date, referrer_key
          ) r
          group by link_id, stat_date
        )
        select
          t.link_id,
          t.stat_date,
          t.total_clicks,
          t.unique_visitors,
          coalesce(d.device_breakdown, '{}'::jsonb) as device_breakdown,
          coalesce(r.referrer_breakdown, '{}'::jsonb) as referrer_breakdown
        from totals t
        left join devices d on d.link_id = t.link_id and d.stat_date = t.stat_date
        left join referrers r on r.link_id = t.link_id and r.stat_date = t.stat_date
      `);

      const statRows = grouped as unknown as Array<{
        link_id: number | string;
        stat_date: string;
        total_clicks: number | string;
        unique_visitors: number | string;
        device_breakdown: unknown;
        referrer_breakdown: unknown;
      }>;

      let totalRolled = 0;
      for (const s of statRows) {
        const linkId = Number(s.link_id);
        const statDate = String(s.stat_date).slice(0, 10);
        const incomingClicks = Number(s.total_clicks);
        const incomingUnique = Number(s.unique_visitors);
        const incomingDevices = parseCountMap(s.device_breakdown);
        const incomingReferrers = parseCountMap(s.referrer_breakdown);
        totalRolled += incomingClicks;

        const [existingStat] = await tx
          .select()
          .from(linkDailyStats)
          .where(and(eq(linkDailyStats.linkId, linkId), eq(linkDailyStats.statDate, statDate)))
          .limit(1);

        if (!existingStat) {
          await tx.insert(linkDailyStats).values({
            linkId,
            statDate,
            totalClicks: incomingClicks,
            uniqueVisitors: incomingUnique,
            deviceBreakdown: incomingDevices,
            referrerBreakdown: incomingReferrers,
          });
        } else {
          const nextTotal = existingStat.totalClicks + incomingClicks;
          const nextUnique = Math.min(
            nextTotal,
            Math.max(existingStat.uniqueVisitors, incomingUnique),
          );
          await tx
            .update(linkDailyStats)
            .set({
              totalClicks: nextTotal,
              uniqueVisitors: nextUnique,
              deviceBreakdown: mergeCountMaps(existingStat.deviceBreakdown, incomingDevices),
              referrerBreakdown: mergeCountMaps(existingStat.referrerBreakdown, incomingReferrers),
            })
            .where(eq(linkDailyStats.id, existingStat.id));
        }
      }

      if (totalRolled > 0) {
        await tx.delete(linkClicks).where(lt(linkClicks.clickedAt, clickCutoff));
      }

      return totalRolled;
    });
  }

  // 4. Purge expired terminal tickets (> ticketRetentionDays anchored on `completed_at`,
  //    excluding `retain_permanently = true` and any ticket with `borrowed`/`pending_approval` loans; D6 / F-06).
  //    F-12: ALWAYS delete any remaining `loans.return_photo_path` from Storage BEFORE deleting tickets!
  const purgeTicketWhere = and(
    inArray(tickets.status, [...TERMINAL_TICKET_STATUSES]),
    eq(tickets.retainPermanently, false),
    isNotNull(tickets.completedAt),
    lt(tickets.completedAt, ticketCutoff),
    sql`not exists (
      select 1
      from public.loans l
      where l.ticket_id = ${tickets.id}
        and l.status in ('borrowed', 'pending_approval')
    )`,
  );

  const ticketsToPurge = await db.select({ id: tickets.id }).from(tickets).where(purgeTicketWhere);

  let purgedTickets = 0;
  if (ticketsToPurge.length > 0) {
    const candidateTicketIds = ticketsToPurge.map((t) => t.id);
    const prePurgeLoans = await db
      .select({
        ticketId: loans.ticketId,
        returnPhotoPath: loans.returnPhotoPath,
      })
      .from(loans)
      .where(
        and(
          inArray(loans.ticketId, candidateTicketIds),
          isNotNull(loans.returnPhotoPath),
          isNull(loans.returnPhotoDeletedAt),
        ),
      );

    const step2PhotoPaths = new Set(
      loansWithOldPhotos.map((r) => r.returnPhotoPath).filter((p): p is string => Boolean(p)),
    );
    const prePurgePhotoPaths = prePurgeLoans
      .map((r) => r.returnPhotoPath)
      .filter((p): p is string => Boolean(p));

    if (dryRun) {
      const additionalPrePurgePhotos = prePurgePhotoPaths.filter((p) => !step2PhotoPaths.has(p));
      deletedReturnPhotos += additionalPrePurgePhotos.length;
      purgedTickets = candidateTicketIds.length;
    } else {
      let storageCleanOk = true;
      if (prePurgePhotoPaths.length > 0) {
        const supabase = createSupabaseAdminClient();
        const { error } = await supabase.storage.from(PROOFS_BUCKET).remove(prePurgePhotoPaths);
        if (error) {
          storageCleanOk = false;
          logSafeError(
            "[retention] Aborting ticket purge for rows with unremoved proof photos:",
            error,
          );
        } else {
          deletedReturnPhotos += prePurgePhotoPaths.length;
        }
      }

      const photoBlockedTicketIds = new Set(
        storageCleanOk ? [] : prePurgeLoans.map((r) => r.ticketId),
      );
      const safeDeleteIds = candidateTicketIds.filter((id) => !photoBlockedTicketIds.has(id));
      if (safeDeleteIds.length > 0) {
        const purgedTicketRows = await db
          .delete(tickets)
          .where(inArray(tickets.id, safeDeleteIds))
          .returning({ id: tickets.id });
        purgedTickets = purgedTicketRows.length;
      }
    }
  }

  // 5. Reconcile orphan Storage objects with no matching DB row (report-only in dryRun, delete on execute; F-12)
  const reconciliation = await reconcileOrphanStorageObjects({ dryRun });

  // 6. Purge expired rate limit buckets
  let purgedRateLimits = 0;
  if (dryRun) {
    const [rateRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(rateLimits)
      .where(lt(rateLimits.resetAt, sql`now()`));
    purgedRateLimits = Number(rateRow?.total ?? 0);
  } else {
    const purgedRateRows = await db
      .delete(rateLimits)
      .where(lt(rateLimits.resetAt, sql`now()`))
      .returning({ key: rateLimits.key });
    purgedRateLimits = purgedRateRows.length;
  }

  const summary: RetentionRunSummary = {
    dryRun,
    dryRunOnlyEnforced,
    policy,
    anonymizedTickets,
    anonymizedTicketEvents,
    anonymizedTelegramNotifications,
    purgedTelegramNotifications,
    deletedReturnPhotos,
    reconciledOrphanPhotos: reconciliation.reconciledOrphanPhotos,
    orphanStorageObjects: reconciliation.orphanStorageObjects,
    reconciliationNotices: reconciliation.reconciliationNotices,
    rolledUpClicks,
    purgedTickets,
    purgedRateLimits,
  };

  if (options?.persistReport !== false) {
    try {
      await setSettingValue({
        key: RETENTION_LAST_REPORT_SETTING_KEY,
        value: buildRetentionLastReport(summary, options?.source ?? "internal"),
        description:
          "Ringkasan non-PII hasil dry-run atau eksekusi retensi data terakhir untuk ditampilkan di Admin Panel.",
      });
    } catch (reportErr) {
      logSafeError("[retention] Failed to persist last retention report:", reportErr);
    }
  }

  return summary;
}
