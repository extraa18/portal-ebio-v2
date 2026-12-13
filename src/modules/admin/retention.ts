import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  inventoryItems,
  linkClicks,
  linkDailyStats,
  loans,
  rateLimits,
  telegramNotifications,
  tickets,
} from "@/db/schema";
import { getSettingValue } from "@/lib/settings";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServiceFormConfig } from "@/modules/forms/registry";
import { getPiiFieldNames } from "@/modules/forms/validators";
import { CATALOG_BUCKET, PROOFS_BUCKET } from "@/modules/inventory/storage";
import { TERMINAL_TICKET_STATUSES } from "@/modules/tickets/status";
import type { ServiceType } from "@/types";

export interface RetentionPolicy {
  ticketRetentionDays: number;
  contactAnonymizeAfterDays: number;
  returnPhotoRetentionDays: number;
  rawClickRetentionDays: number;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  ticketRetentionDays: 730,
  contactAnonymizeAfterDays: 180,
  returnPhotoRetentionDays: 90,
  rawClickRetentionDays: 365,
};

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

  return {
    ticketRetentionDays,
    contactAnonymizeAfterDays,
    returnPhotoRetentionDays,
    rawClickRetentionDays,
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

export interface RetentionRunSummary {
  dryRun: boolean;
  policy: RetentionPolicy;
  anonymizedTickets: number;
  anonymizedTelegramNotifications: number;
  purgedTelegramNotifications: number;
  deletedReturnPhotos: number;
  reconciledOrphanPhotos: number;
  orphanStorageObjects: string[];
  rolledUpClicks: number;
  purgedTickets: number;
  purgedRateLimits: number;
}

export interface StorageReconciliationResult {
  reconciledOrphanPhotos: number;
  orphanStorageObjects: string[];
}

function normalizeListedPath(prefix: string, name: string): string {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");
  const cleanName = name.replace(/^\/+/, "");
  if (!cleanPrefix) return cleanName;
  return cleanName.startsWith(`${cleanPrefix}/`) ? cleanName : `${cleanPrefix}/${cleanName}`;
}

/**
 * Reconciles Supabase Storage buckets (`inventory-proofs` & `inventory-catalog`) against DB rows
 * (`loans.return_photo_path` & `inventory_items.photo_path`).
 * Reports orphan objects in `dryRun: true` without deleting, and deletes them in `dryRun: false` (F-12).
 */
export async function reconcileOrphanStorageObjects(options?: {
  dryRun?: boolean;
}): Promise<StorageReconciliationResult> {
  const dryRun = Boolean(options?.dryRun);
  const db = getDb();
  const orphanStorageObjects: string[] = [];

  try {
    const supabase = createSupabaseAdminClient();

    // 1. Check `inventory-proofs` (`proofs/` prefix) against `public.loans.return_photo_path`
    const [{ data: listedProofs, error: proofListErr }, loanPathRows] = await Promise.all([
      supabase.storage.from(PROOFS_BUCKET).list("proofs", { limit: 500 }),
      db
        .select({ path: loans.returnPhotoPath })
        .from(loans)
        .where(isNotNull(loans.returnPhotoPath)),
    ]);

    const referencedProofs = new Set(
      loanPathRows.map((r) => r.path).filter((p): p is string => Boolean(p)),
    );
    const orphanProofPaths: string[] = [];
    if (!proofListErr && Array.isArray(listedProofs)) {
      for (const entry of listedProofs) {
        if (!entry?.name || entry.name === ".emptyFolderPlaceholder") continue;
        const fullPath = normalizeListedPath("proofs", entry.name);
        if (!referencedProofs.has(fullPath)) {
          orphanProofPaths.push(fullPath);
          orphanStorageObjects.push(`${PROOFS_BUCKET}/${fullPath}`);
        }
      }
    }

    // 2. Check `inventory-catalog` (`items/` prefix) against `public.inventory_items.photo_path`
    const [{ data: listedCatalog, error: catalogListErr }, itemPathRows] = await Promise.all([
      supabase.storage.from(CATALOG_BUCKET).list("items", { limit: 500 }),
      db
        .select({ path: inventoryItems.photoPath })
        .from(inventoryItems)
        .where(isNotNull(inventoryItems.photoPath)),
    ]);

    const referencedCatalog = new Set(
      itemPathRows.map((r) => r.path).filter((p): p is string => Boolean(p)),
    );
    const orphanCatalogPaths: string[] = [];
    if (!catalogListErr && Array.isArray(listedCatalog)) {
      for (const entry of listedCatalog) {
        if (!entry?.name || entry.name === ".emptyFolderPlaceholder") continue;
        const fullPath = normalizeListedPath("items", entry.name);
        if (!referencedCatalog.has(fullPath)) {
          orphanCatalogPaths.push(fullPath);
          orphanStorageObjects.push(`${CATALOG_BUCKET}/${fullPath}`);
        }
      }
    }

    if (dryRun) {
      return {
        reconciledOrphanPhotos: orphanStorageObjects.length,
        orphanStorageObjects,
      };
    }

    let deletedCount = 0;
    if (orphanProofPaths.length > 0) {
      const { error } = await supabase.storage.from(PROOFS_BUCKET).remove(orphanProofPaths);
      if (!error) {
        deletedCount += orphanProofPaths.length;
      } else {
        console.error("[retention/reconcile] Failed removing orphan proofs:", error.message);
      }
    }
    if (orphanCatalogPaths.length > 0) {
      const { error } = await supabase.storage.from(CATALOG_BUCKET).remove(orphanCatalogPaths);
      if (!error) {
        deletedCount += orphanCatalogPaths.length;
      } else {
        console.error(
          "[retention/reconcile] Failed removing orphan catalog photos:",
          error.message,
        );
      }
    }

    return {
      reconciledOrphanPhotos: deletedCount,
      orphanStorageObjects,
    };
  } catch (err) {
    console.error("[retention/reconcile] Storage reconciliation skipped:", err);
    return { reconciledOrphanPhotos: 0, orphanStorageObjects: [] };
  }
}

export interface RetentionRunOptions {
  dryRun?: boolean;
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
  const dryRun = Boolean(options?.dryRun);
  const db = getDb();
  const policy = await getRetentionPolicy();
  const now = Date.now();

  const anonymizeCutoff = new Date(now - policy.contactAnonymizeAfterDays * 86_400_000);
  const telegramPurgeCutoff = new Date(
    now - Math.min(policy.contactAnonymizeAfterDays, 180) * 86_400_000,
  );
  const photoCutoff = new Date(now - policy.returnPhotoRetentionDays * 86_400_000);
  const clickCutoff = new Date(now - policy.rawClickRetentionDays * 86_400_000);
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
        console.error("[retention] Failed deleting old return photos:", error.message);
      }
    }
  }

  // 3. Roll up raw shortlink clicks older than `rawClickRetentionDays` into `link_daily_stats`
  let rolledUpClicks = 0;
  if (dryRun) {
    const [clickCountRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(linkClicks)
      .where(lt(linkClicks.clickedAt, clickCutoff));
    rolledUpClicks = Number(clickCountRow?.total ?? 0);
  } else {
    rolledUpClicks = await db.transaction(async (tx) => {
      const grouped = await tx.execute(sql`
        select
          link_id,
          to_char((clicked_at at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD') as stat_date,
          count(*)::int as total_clicks,
          count(distinct ip_hash)::int as unique_visitors
        from public.link_clicks
        where clicked_at < ${clickCutoff.toISOString()}::timestamptz
        group by link_id, (clicked_at at time zone 'Asia/Jakarta')::date
      `);

      const statRows = grouped as unknown as Array<{
        link_id: number;
        stat_date: string;
        total_clicks: number;
        unique_visitors: number;
      }>;

      let totalRolled = 0;
      for (const s of statRows) {
        totalRolled += Number(s.total_clicks);
        await tx
          .insert(linkDailyStats)
          .values({
            linkId: Number(s.link_id),
            statDate: String(s.stat_date).slice(0, 10),
            totalClicks: Number(s.total_clicks),
            uniqueVisitors: Number(s.unique_visitors),
          })
          .onConflictDoUpdate({
            target: [linkDailyStats.linkId, linkDailyStats.statDate],
            set: {
              totalClicks: sql`${linkDailyStats.totalClicks} + ${Number(s.total_clicks)}`,
              uniqueVisitors: sql`${linkDailyStats.uniqueVisitors} + ${Number(s.unique_visitors)}`,
            },
          });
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
          console.error(
            "[retention] Aborting ticket purge for rows with unremoved proof photos:",
            error.message,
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

  return {
    dryRun,
    policy,
    anonymizedTickets,
    anonymizedTelegramNotifications,
    purgedTelegramNotifications,
    deletedReturnPhotos,
    reconciledOrphanPhotos: reconciliation.reconciledOrphanPhotos,
    orphanStorageObjects: reconciliation.orphanStorageObjects,
    rolledUpClicks,
    purgedTickets,
    purgedRateLimits,
  };
}
