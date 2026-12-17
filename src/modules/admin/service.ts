import { and, asc, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { getPgErrorCode } from "@/db/errors";
import { SYSTEM_RESERVED_SLUGS } from "@/db/defaults";
import {
  admins,
  links,
  loans,
  telegramNotifications,
  ticketEvents,
  tickets,
  type AdminRow,
} from "@/db/schema";
import { invalidateAdminWhitelistCache } from "@/lib/auth/admin";
import { isValidCalendarDate } from "@/lib/date-utils";
import { safeZodText, sanitizeUserText } from "@/lib/text-sanitize";
import { getSettingValue, setSettingValuesBatch } from "@/lib/settings";
import { getServiceFormConfig } from "@/modules/forms/registry";
import {
  formatAdminStatusChangedEventNote,
  formatTokenRotationEventNote,
} from "@/modules/tickets/event-notes";
import { isTerminalTicketStatus, isTicketTransitionAllowed } from "@/modules/tickets/status";
import type { FormOptionItem } from "@/modules/forms/types";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { getInventoryPolicy } from "@/modules/inventory/service";
import {
  inventoryPolicySchema,
  type InventoryPolicy,
  type LoanItemSummary,
} from "@/modules/inventory/types";
import { formatHumanDateId, formatPhoneForDisplay } from "@/modules/tickets/message-template";
import {
  buildPublicTrackingPath,
  formatPublicTrackingCode,
  generatePublicTrackingToken,
} from "@/modules/tickets/tracking-token";
import type { AdminRole, ServiceType, TicketStatus } from "@/types";
import { getRetentionPolicy, type RetentionPolicy } from "./retention";

// =============================================================================
// 1. Dashboard Summary (Live KPIs)
// =============================================================================

export interface AdminDashboardSummary {
  counts: {
    newTickets: number;
    processingTickets: number;
    completedTickets: number;
    overdueLoans: number;
    activeLinks: number;
    totalClicks: number;
  };
  recentActiveTickets: Array<{
    id: number;
    code: string;
    service: ServiceType;
    status: TicketStatus;
    title: string;
    department: string | null;
    assignedName: string | null;
    dueDate: string | null;
    createdAt: string;
  }>;
  topLinks: Array<{
    id: number;
    slug: string;
    title: string | null;
    targetUrl: string;
    clickCount: number;
    active: boolean;
  }>;
}

export async function getAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  const db = getDb();
  const todayWib = getTodayWibDateString();

  const [ticketCounts, overdueRow, linkAgg, recentActive, topLinks] = await Promise.all([
    db
      .select({
        status: tickets.status,
        total: sql<number>`count(*)::int`,
      })
      .from(tickets)
      .groupBy(tickets.status),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(loans)
      .where(and(eq(loans.status, "borrowed"), lt(loans.dueDate, todayWib))),
    db
      .select({
        activeLinks: sql<number>`count(*) filter (where ${links.active} = true)::int`,
        totalClicks: sql<number>`coalesce(sum(${links.clickCount}), 0)::int`,
      })
      .from(links),
    db
      .select({
        id: tickets.id,
        code: tickets.code,
        service: tickets.service,
        status: tickets.status,
        title: tickets.title,
        department: tickets.department,
        assignedName: tickets.assignedName,
        dueDate: tickets.dueDate,
        createdAt: tickets.createdAt,
      })
      .from(tickets)
      .where(inArray(tickets.status, ["baru", "diproses"]))
      .orderBy(desc(tickets.createdAt))
      .limit(6),
    db
      .select({
        id: links.id,
        slug: links.slug,
        title: links.title,
        targetUrl: links.targetUrl,
        clickCount: links.clickCount,
        active: links.active,
      })
      .from(links)
      .orderBy(desc(links.clickCount), desc(links.createdAt))
      .limit(5),
  ]);

  const countMap = new Map<string, number>();
  for (const row of ticketCounts) {
    countMap.set(row.status, Number(row.total));
  }

  return {
    counts: {
      newTickets: countMap.get("baru") ?? 0,
      processingTickets: countMap.get("diproses") ?? 0,
      completedTickets: countMap.get("selesai") ?? 0,
      overdueLoans: Number(overdueRow[0]?.total ?? 0),
      activeLinks: Number(linkAgg[0]?.activeLinks ?? 0),
      totalClicks: Number(linkAgg[0]?.totalClicks ?? 0),
    },
    recentActiveTickets: recentActive.map((t) => ({
      ...t,
      createdAt: t.createdAt.toISOString(),
    })),
    topLinks,
  };
}

// =============================================================================
// 2. Admin Ticket List, Detail & Mutations
// =============================================================================

export interface AdminTicketListItem {
  id: number;
  code: string;
  service: ServiceType;
  status: TicketStatus;
  title: string;
  department: string | null;
  requesterName: string | null;
  requesterContact: string | null;
  assignedName: string | null;
  dueDate: string | null;
  retainPermanently: boolean;
  contactAnonymizedAt: string | null;
  createdAt: string;
  completedAt: string | null;
  /** Populated only when explicitly requested by super-admin CSV export (`includePayload: true`, D12). */
  payload?: Record<string, unknown> | null;
}

export const ADMIN_CSV_EXPORT_MAX_ROWS = 5_000;

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&");
}

export interface AdminTicketQueryResult {
  items: AdminTicketListItem[];
  totalCount: number;
  limit: number;
  offset: number;
  truncated: boolean;
}

export async function queryAdminTickets(filters?: {
  service?: string;
  status?: string;
  department?: string;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
  offset?: number;
  maxLimit?: number;
  includePayload?: boolean;
}): Promise<AdminTicketQueryResult> {
  const db = getDb();
  const maxAllowed = Math.min(Math.max(filters?.maxLimit ?? 500, 1), ADMIN_CSV_EXPORT_MAX_ROWS);
  const limit = Math.min(Math.max(filters?.limit ?? 100, 1), maxAllowed);
  const offset = Math.max(filters?.offset ?? 0, 0);
  const conditions = [];

  if (filters?.service && ["surat", "desain", "konsul", "inventaris"].includes(filters.service)) {
    conditions.push(eq(tickets.service, filters.service as ServiceType));
  }
  if (
    filters?.status &&
    ["baru", "diproses", "selesai", "ditolak", "dibatalkan"].includes(filters.status)
  ) {
    conditions.push(eq(tickets.status, filters.status as TicketStatus));
  }
  if (filters?.department && filters.department !== "all") {
    conditions.push(eq(tickets.department, filters.department));
  }
  if (filters?.from && isValidCalendarDate(filters.from)) {
    conditions.push(gte(tickets.createdAt, new Date(`${filters.from}T00:00:00+07:00`)));
  }
  if (filters?.to && isValidCalendarDate(filters.to)) {
    conditions.push(lte(tickets.createdAt, new Date(`${filters.to}T23:59:59.999+07:00`)));
  }

  const trimmedQ = filters?.q?.trim() ?? "";
  if (trimmedQ) {
    const pattern = `%${escapeLikePattern(trimmedQ)}%`;
    conditions.push(
      sql`(
        ${tickets.code} ilike ${pattern} escape '\\'
        or ${tickets.title} ilike ${pattern} escape '\\'
        or coalesce(${tickets.department}, '') ilike ${pattern} escape '\\'
        or coalesce(${tickets.requesterName}, '') ilike ${pattern} escape '\\'
        or coalesce(${tickets.assignedName}, '') ilike ${pattern} escape '\\'
      )`,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const includePayload = filters?.includePayload === true;

  const [countResult, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(tickets)
      .where(whereClause),
    includePayload
      ? db
          .select({
            id: tickets.id,
            code: tickets.code,
            service: tickets.service,
            status: tickets.status,
            title: tickets.title,
            department: tickets.department,
            requesterName: tickets.requesterName,
            requesterContact: tickets.requesterContact,
            assignedName: tickets.assignedName,
            dueDate: tickets.dueDate,
            retainPermanently: tickets.retainPermanently,
            contactAnonymizedAt: tickets.contactAnonymizedAt,
            createdAt: tickets.createdAt,
            completedAt: tickets.completedAt,
            payload: tickets.payload,
          })
          .from(tickets)
          .where(whereClause)
          .orderBy(desc(tickets.createdAt), desc(tickets.id))
          .limit(limit)
          .offset(offset)
      : db
          .select({
            id: tickets.id,
            code: tickets.code,
            service: tickets.service,
            status: tickets.status,
            title: tickets.title,
            department: tickets.department,
            requesterName: tickets.requesterName,
            requesterContact: tickets.requesterContact,
            assignedName: tickets.assignedName,
            dueDate: tickets.dueDate,
            retainPermanently: tickets.retainPermanently,
            contactAnonymizedAt: tickets.contactAnonymizedAt,
            createdAt: tickets.createdAt,
            completedAt: tickets.completedAt,
          })
          .from(tickets)
          .where(whereClause)
          .orderBy(desc(tickets.createdAt), desc(tickets.id))
          .limit(limit)
          .offset(offset),
  ]);

  const totalCount = Number(countResult[0]?.total ?? 0);
  const items = rows.map((r): AdminTicketListItem => ({
    ...r,
    contactAnonymizedAt: r.contactAnonymizedAt ? r.contactAnonymizedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    ...("payload" in r
      ? {
          payload:
            r.payload && typeof r.payload === "object" && !Array.isArray(r.payload)
              ? (r.payload as Record<string, unknown>)
              : null,
        }
      : {}),
  }));

  return {
    items,
    totalCount,
    limit,
    offset,
    truncated: offset + items.length < totalCount,
  };
}

export async function listAdminTickets(filters?: {
  service?: string;
  status?: string;
  department?: string;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<AdminTicketListItem[]> {
  const result = await queryAdminTickets(filters);
  return result.items;
}

export interface AdminTicketDetail {
  id: number;
  code: string;
  publicTrackingCode: string;
  trackingPath: string;
  service: ServiceType;
  status: TicketStatus;
  title: string;
  department: string | null;
  requesterName: string | null;
  requesterContact: string | null;
  assignedName: string | null;
  dueDate: string | null;
  retainPermanently: boolean;
  contactAnonymizedAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  fields: Array<{ label: string; value: string; isUrl?: boolean }>;
  events: Array<{
    id: number;
    type: string;
    fromStatus: TicketStatus | null;
    toStatus: TicketStatus | null;
    actorType: string;
    actorName: string;
    note: string | null;
    isPublic: boolean;
    createdAt: string;
  }>;
}

export async function getAdminTicketDetail(ticketId: number): Promise<AdminTicketDetail | null> {
  const db = getDb();
  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, ticketId)).limit(1);
  if (!ticket) return null;

  const events = await db
    .select()
    .from(ticketEvents)
    .where(eq(ticketEvents.ticketId, ticket.id))
    .orderBy(asc(ticketEvents.createdAt));

  // Build human-readable field list from service form config or inventory payload
  const fields: Array<{ label: string; value: string; isUrl?: boolean }> = [];
  const payload = (ticket.payload ?? {}) as Record<string, unknown>;

  if (ticket.service !== "inventaris") {
    const config = getServiceFormConfig(ticket.service);
    if (config) {
      for (const field of config.fields) {
        if (field.type === "checkbox") {
          if (payload[field.name] === true) {
            fields.push({ label: field.label, value: "Ya" });
          }
          continue;
        }
        const raw = payload[field.name];
        if (Array.isArray(raw)) {
          const items = raw.map((v) => String(v).trim()).filter(Boolean);
          if (items.length > 0) {
            fields.push({
              label: field.messageLabel ?? field.label,
              value: items.join(field.type === "url-list" ? "\n" : ", "),
              isUrl: field.type === "url-list",
            });
          }
        } else if (typeof raw === "string" && raw.trim()) {
          let value = raw.trim();
          if (field.type === "date") value = formatHumanDateId(value);
          else if (field.type === "tel") value = formatPhoneForDisplay(value);
          fields.push({
            label: field.messageLabel ?? field.label,
            value,
            isUrl: field.type === "url",
          });
        }
      }
    }
  } else {
    if (typeof payload.borrowDate === "string" && typeof payload.dueDate === "string") {
      fields.push({
        label: "Jadwal Peminjaman",
        value: `${formatHumanDateId(payload.borrowDate)} – ${formatHumanDateId(payload.dueDate)}`,
      });
    }
    if (Array.isArray(payload.items)) {
      const list = (payload.items as LoanItemSummary[])
        .map((i) => `${i.itemName} (${i.qty}x)`)
        .join("\n");
      if (list) fields.push({ label: "Daftar Barang", value: list });
    }
    if (typeof payload.note === "string" && payload.note.trim()) {
      fields.push({ label: "Catatan Peminjam", value: payload.note.trim() });
    }
  }

  return {
    id: ticket.id,
    code: ticket.code,
    publicTrackingCode: formatPublicTrackingCode(ticket.code, ticket.publicToken),
    trackingPath: buildPublicTrackingPath(ticket.code, ticket.publicToken),
    service: ticket.service,
    status: ticket.status,
    title: ticket.title,
    department: ticket.department,
    requesterName: ticket.requesterName,
    requesterContact: ticket.requesterContact,
    assignedName: ticket.assignedName,
    dueDate: ticket.dueDate,
    retainPermanently: ticket.retainPermanently,
    contactAnonymizedAt: ticket.contactAnonymizedAt
      ? ticket.contactAnonymizedAt.toISOString()
      : null,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    completedAt: ticket.completedAt ? ticket.completedAt.toISOString() : null,
    fields,
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      actorType: e.actorType,
      actorName: e.actorName,
      note: e.note,
      isPublic: e.isPublic,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

interface LockedTicketRow {
  id: number | string;
  service: ServiceType;
  status: TicketStatus;
  assigned_to: number | null;
  retain_permanently: boolean;
}

export async function updateAdminTicket(params: {
  ticketId: number;
  admin: AdminRow;
  status?: TicketStatus;
  assignToSelf?: boolean;
  retainPermanently?: boolean;
  note?: string;
  isPublicNote?: boolean;
}): Promise<
  { ok: true; detail: AdminTicketDetail } | { ok: false; status: number; message: string }
> {
  let trimmedNote = "";
  if (typeof params.note === "string" && params.note.length > 0) {
    const sanitized = sanitizeUserText(params.note, { multiline: true });
    if (!sanitized.ok) {
      return { ok: false, status: 400, message: sanitized.message };
    }
    trimmedNote = sanitized.value;
  }

  const db = getDb();

  const txOutcome = await db.transaction(async (tx) => {
    const lockedRows = (await tx.execute(sql`
      select id, service, status, assigned_to, retain_permanently
      from public.tickets
      where id = ${params.ticketId}
      for update
    `)) as unknown as LockedTicketRow[];

    const existing = lockedRows[0];
    if (!existing) {
      return { ok: false as const, status: 404, message: "Tiket tidak ditemukan." };
    }

    const ticketId = Number(existing.id);
    const nextStatus = params.status ?? existing.status;
    const statusChanged = nextStatus !== existing.status;

    // DEC-021 (Option a): INV-* status may ONLY be mutated via Inventory flows (`/admin/inventaris` or return flow)
    if (existing.service === "inventaris" && statusChanged) {
      return {
        ok: false as const,
        status: 400,
        message:
          "Status tiket inventaris hanya dapat diubah melalui menu Admin > Inventaris agar stok dan status peminjaman tetap sinkron.",
      };
    }

    // DEC-021: Enforce valid ticket status transition matrix (no rollback to `baru`, `dibatalkan` is pure terminal)
    if (statusChanged && !isTicketTransitionAllowed(existing.status, nextStatus)) {
      return {
        ok: false as const,
        status: 400,
        message: `Perubahan status dari "${existing.status}" ke "${nextStatus}" tidak diizinkan.`,
      };
    }

    const assignChanged = Boolean(params.assignToSelf) && existing.assigned_to !== params.admin.id;
    const retainChanged =
      typeof params.retainPermanently === "boolean" &&
      params.retainPermanently !== existing.retain_permanently;

    // DEC-009 & DEC-021: populate `completedAt` on terminal statuses, NEVER clear `completedAt` on limited re-open
    const shouldStampCompletedAt = statusChanged && isTerminalTicketStatus(nextStatus);

    if (statusChanged || assignChanged || retainChanged) {
      await tx
        .update(tickets)
        .set({
          status: nextStatus,
          ...(params.assignToSelf
            ? { assignedTo: params.admin.id, assignedName: params.admin.name }
            : {}),
          ...(typeof params.retainPermanently === "boolean"
            ? { retainPermanently: params.retainPermanently }
            : {}),
          ...(shouldStampCompletedAt ? { completedAt: sql`now()` } : {}),
          updatedAt: sql`now()`,
        })
        .where(eq(tickets.id, ticketId));
    }

    // F-19: Emit each orthogonal audit event independently (no mutually exclusive `else if`).
    // System status/assignment milestones are always neutral & public (`isPublic: true`) and NEVER
    // embed free-form admin notes; admin notes live in their own event honoring `isPublicNote === true`.
    if (statusChanged) {
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "status_changed",
        fromStatus: existing.status,
        toStatus: nextStatus,
        actorType: "admin",
        actorAdminId: params.admin.id,
        actorName: params.admin.name,
        note: formatAdminStatusChangedEventNote(nextStatus, params.admin.name),
        isPublic: true,
      });
    }

    if (assignChanged) {
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "assigned",
        fromStatus: nextStatus,
        toStatus: nextStatus,
        actorType: "admin",
        actorAdminId: params.admin.id,
        actorName: params.admin.name,
        note: `Tiket diambil alih oleh ${params.admin.name}.`,
        isPublic: true,
      });
    }

    if (retainChanged) {
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "retention_hold_toggled",
        fromStatus: nextStatus,
        toStatus: nextStatus,
        actorType: "admin",
        actorAdminId: params.admin.id,
        actorName: params.admin.name,
        note: params.retainPermanently
          ? `Tahan data diaktifkan oleh ${params.admin.name} (dikecualikan dari pembersihan otomatis).`
          : `Tahan data dinonaktifkan oleh ${params.admin.name}.`,
        isPublic: false,
      });
    }

    if (trimmedNote) {
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "internal_note",
        fromStatus: nextStatus,
        toStatus: nextStatus,
        actorType: "admin",
        actorAdminId: params.admin.id,
        actorName: params.admin.name,
        note: trimmedNote,
        isPublic: params.isPublicNote === true,
      });
    }

    return { ok: true as const, ticketId };
  });

  if (!txOutcome.ok) {
    return txOutcome;
  }

  const detail = await getAdminTicketDetail(txOutcome.ticketId);
  if (!detail) {
    return { ok: false, status: 404, message: "Tiket tidak ditemukan." };
  }

  return { ok: true, detail };
}

/**
 * Super-admin-only rotation of a ticket's `public_token` (F-15).
 * Explicitly enables transaction-local session flag `ebio.allow_public_token_rotate = 'on'`
 * required by DB trigger `guard_ticket_public_token_change`, retries on rare `23505` collisions,
 * and records an internal audit event WITHOUT logging either the old or new token.
 */
export async function rotateTicketPublicToken(params: {
  ticketId: number;
  admin: AdminRow;
}): Promise<
  { ok: true; detail: AdminTicketDetail } | { ok: false; status: number; message: string }
> {
  // Defense-in-depth super-admin role check at the service layer (NEW-09)
  if (params.admin.role !== "admin" || !params.admin.active) {
    return {
      ok: false,
      status: 403,
      message: "Hanya Admin Penuh yang dapat membuat tautan lacak baru.",
    };
  }

  const db = getDb();

  const txOutcome = await db.transaction(async (tx) => {
    const lockedRows = (await tx.execute(sql`
      select id, code, status, public_token
      from public.tickets
      where id = ${params.ticketId}
      for update
    `)) as unknown as Array<{
      id: number | string;
      code: string;
      status: TicketStatus;
      public_token: string;
    }>;

    const existing = lockedRows[0];
    if (!existing) {
      return { ok: false as const, status: 404, message: "Tiket tidak ditemukan." };
    }

    const ticketId = Number(existing.id);

    // Authorize this transaction ONLY to bypass `guard_ticket_public_token_change`
    await tx.execute(sql`select set_config('ebio.allow_public_token_rotate', 'on', true)`);

    let rotatedToken: string | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      let nextToken = generatePublicTrackingToken();
      while (nextToken === existing.public_token) {
        nextToken = generatePublicTrackingToken();
      }
      try {
        await tx.transaction(async (sp) => {
          await sp
            .update(tickets)
            .set({
              publicToken: nextToken,
              updatedAt: sql`now()`,
            })
            .where(eq(tickets.id, ticketId));
        });
        rotatedToken = nextToken;
        break;
      } catch (err) {
        if (getPgErrorCode(err) === "23505" && attempt < 4) {
          continue;
        }
        throw err;
      }
    }

    if (!rotatedToken) {
      throw new Error("Failed to rotate ticket public token after retries.");
    }

    // NEW-09: Update pending Telegram outbox rows for this ticket so no revoked token is ever sent
    const pendingNotifs = await tx
      .select({
        id: telegramNotifications.id,
        payloadHtml: telegramNotifications.payloadHtml,
        replyMarkup: telegramNotifications.replyMarkup,
      })
      .from(telegramNotifications)
      .where(
        and(
          eq(telegramNotifications.ticketId, ticketId),
          eq(telegramNotifications.status, "pending"),
        ),
      );

    if (pendingNotifs.length > 0) {
      const oldTrackingCode = formatPublicTrackingCode(existing.code, existing.public_token);
      const newTrackingCode = formatPublicTrackingCode(existing.code, rotatedToken);
      const escapedOld = oldTrackingCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const oldTrackingRe = new RegExp(escapedOld, "gi");

      for (const notif of pendingNotifs) {
        const nextPayloadHtml = notif.payloadHtml.replace(oldTrackingRe, newTrackingCode);
        const nextReplyMarkup = notif.replyMarkup
          ? (JSON.parse(
              JSON.stringify(notif.replyMarkup).replace(oldTrackingRe, newTrackingCode),
            ) as Record<string, unknown>)
          : null;

        await tx
          .update(telegramNotifications)
          .set({
            payloadHtml: nextPayloadHtml,
            replyMarkup: nextReplyMarkup,
            updatedAt: sql`now()`,
          })
          .where(eq(telegramNotifications.id, notif.id));
      }
    }

    await tx.insert(ticketEvents).values({
      ticketId,
      type: "internal_note",
      fromStatus: existing.status,
      toStatus: existing.status,
      actorType: "admin",
      actorAdminId: params.admin.id,
      actorName: params.admin.name,
      note: formatTokenRotationEventNote(params.admin.name),
      isPublic: false,
    });

    return { ok: true as const, ticketId };
  });

  if (!txOutcome.ok) {
    return txOutcome;
  }

  const detail = await getAdminTicketDetail(txOutcome.ticketId);
  if (!detail) {
    return { ok: false, status: 404, message: "Tiket tidak ditemukan." };
  }

  return { ok: true, detail };
}

// =============================================================================
// 3. Monthly Recap & Analytics
// =============================================================================

export interface MonthlyRecapData {
  months: Array<{
    month: string; // YYYY-MM
    surat: number;
    desain: number;
    konsul: number;
    inventaris: number;
    total: number;
  }>;
  avgCompletionHours: number | null;
  totalTicketsAllTime: number;
  totalCompletedAllTime: number;
  topDepartments: Array<{ department: string; total: number }>;
  topBorrowedItems: Array<{ itemName: string; totalLoans: number; totalQty: number }>;
}

export async function getMonthlyRecap(monthCount = 6): Promise<MonthlyRecapData> {
  const db = getDb();

  const [monthlyRows, completionAgg, deptRows, topItemsRows] = await Promise.all([
    db.execute(sql`
      select
        to_char(created_at at time zone 'Asia/Jakarta', 'YYYY-MM') as month,
        service,
        count(*)::int as total
      from public.tickets
      where created_at >= (now() - (${monthCount} || ' months')::interval)
      group by 1, 2
      order by 1 asc
    `),
    db.execute(sql`
      select
        count(*)::int as total_all,
        count(*) filter (where status = 'selesai')::int as total_completed,
        round(
          avg(extract(epoch from (completed_at - created_at)) / 3600.0)
            filter (where status = 'selesai' and completed_at is not null),
          1
        )::float as avg_hours
      from public.tickets
    `),
    db.execute(sql`
      select coalesce(department, 'Lainnya') as department, count(*)::int as total
      from public.tickets
      group by 1
      order by 2 desc
      limit 8
    `),
    db.execute(sql`
      select
        i.name as item_name,
        count(distinct li.loan_id)::int as total_loans,
        coalesce(sum(li.qty), 0)::int as total_qty
      from public.loan_items li
      join public.inventory_items i on i.id = li.item_id
      join public.loans l on l.id = li.loan_id
      where l.status != 'cancelled'
      group by i.id, i.name
      order by total_loans desc, total_qty desc
      limit 8
    `),
  ]);

  // Build contiguous month buckets (WIB)
  const monthMap = new Map<
    string,
    {
      month: string;
      surat: number;
      desain: number;
      konsul: number;
      inventaris: number;
      total: number;
    }
  >();
  const now = new Date();
  for (let i = monthCount - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
    monthMap.set(key, { month: key, surat: 0, desain: 0, konsul: 0, inventaris: 0, total: 0 });
  }

  for (const raw of monthlyRows as unknown as Array<{
    month: string;
    service: ServiceType;
    total: number;
  }>) {
    const bucket = monthMap.get(raw.month) ?? {
      month: raw.month,
      surat: 0,
      desain: 0,
      konsul: 0,
      inventaris: 0,
      total: 0,
    };
    const count = Number(raw.total);
    bucket[raw.service] += count;
    bucket.total += count;
    monthMap.set(raw.month, bucket);
  }

  const aggRow = (
    completionAgg as unknown as Array<{
      total_all: number;
      total_completed: number;
      avg_hours: number | null;
    }>
  )[0];

  return {
    months: [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    avgCompletionHours:
      aggRow?.avg_hours !== null && aggRow?.avg_hours !== undefined
        ? Number(aggRow.avg_hours)
        : null,
    totalTicketsAllTime: Number(aggRow?.total_all ?? 0),
    totalCompletedAllTime: Number(aggRow?.total_completed ?? 0),
    topDepartments: (deptRows as unknown as Array<{ department: string; total: number }>).map(
      (r) => ({ department: r.department, total: Number(r.total) }),
    ),
    topBorrowedItems: (
      topItemsRows as unknown as Array<{
        item_name: string;
        total_loans: number;
        total_qty: number;
      }>
    ).map((r) => ({
      itemName: r.item_name,
      totalLoans: Number(r.total_loans),
      totalQty: Number(r.total_qty),
    })),
  };
}

// =============================================================================
// 4. Dynamic Settings & Admin Whitelist Management
// =============================================================================

export interface EditablePortalSettings {
  departments: FormOptionItem[];
  letter_types: FormOptionItem[];
  design_types: FormOptionItem[];
  publication_channels: FormOptionItem[];
  service_contacts: Record<ServiceType, { name: string; whatsapp: string; label: string }>;
  message_templates: Record<ServiceType, { intro: string }>;
  reserved_slugs: string[];
  blocked_domains: string[];
  allowed_punycode_domains?: string[];
  inventory_policy: InventoryPolicy;
  retention_policy: RetentionPolicy;
}

const optionItemSchema = z.object({
  value: safeZodText(z.string().min(1).max(80)),
  label: safeZodText(z.string().min(1).max(80)),
  active: z.boolean().default(true),
});

const cpEntrySchema = z.object({
  name: safeZodText(
    z
      .string()
      .min(1, "Nama tampilan CP tidak boleh kosong.")
      .max(80, "Nama tampilan CP maksimal 80 karakter."),
  ),
  whatsapp: safeZodText(z.string()).refine(
    (v) => v === "" || /^[0-9+\-\s()]{8,24}$/.test(v),
    "Format nomor WhatsApp CP tidak valid (gunakan angka 08... atau 628..., minimal 8 digit).",
  ),
  label: safeZodText(z.string().min(1).max(80)),
});

export const editablePortalSettingsSchema = z.object({
  departments: z.array(optionItemSchema).min(1, "Minimal harus ada 1 departemen."),
  letter_types: z.array(optionItemSchema).min(1, "Minimal harus ada 1 jenis surat."),
  design_types: z.array(optionItemSchema).min(1, "Minimal harus ada 1 jenis desain."),
  publication_channels: z.array(optionItemSchema).min(1, "Minimal harus ada 1 platform publikasi."),
  service_contacts: z.object({
    surat: cpEntrySchema,
    desain: cpEntrySchema,
    konsul: cpEntrySchema,
    inventaris: cpEntrySchema,
  }),
  message_templates: z.object({
    surat: z.object({ intro: z.string().trim().max(240) }),
    desain: z.object({ intro: z.string().trim().max(240) }),
    konsul: z.object({ intro: z.string().trim().max(240) }),
    inventaris: z.object({ intro: z.string().trim().max(240) }),
  }),
  reserved_slugs: z.array(z.string().trim().min(1).max(60)),
  blocked_domains: z.array(z.string().trim().min(1).max(120)),
  allowed_punycode_domains: z.array(z.string().trim().min(1).max(120)).optional(),
  inventory_policy: inventoryPolicySchema,
  retention_policy: z
    .object({
      ticketRetentionDays: z.number().int().min(30).max(3650),
      contactAnonymizeAfterDays: z.number().int().min(7).max(1825),
      returnPhotoRetentionDays: z.number().int().min(7).max(1825),
      rawClickRetentionDays: z.number().int().min(30).max(1825),
      dryRunOnly: z.boolean().default(true),
    })
    .refine(
      (val) => val.ticketRetentionDays >= val.contactAnonymizeAfterDays,
      "Masa simpan tiket tidak boleh lebih pendek dari masa anonimisasi kontak.",
    )
    .refine(
      (val) => val.ticketRetentionDays >= val.returnPhotoRetentionDays,
      "Masa simpan tiket tidak boleh lebih pendek dari masa hapus foto bukti.",
    ),
});

export async function getAllEditableSettings(): Promise<EditablePortalSettings> {
  const [
    departments,
    letter_types,
    design_types,
    publication_channels,
    service_contacts,
    message_templates,
    reserved_slugs,
    blocked_domains,
    allowed_punycode_domains,
    inventory_policy,
    retention_policy,
  ] = await Promise.all([
    getSettingValue<FormOptionItem[]>("departments", []),
    getSettingValue<FormOptionItem[]>("letter_types", []),
    getSettingValue<FormOptionItem[]>("design_types", []),
    getSettingValue<FormOptionItem[]>("publication_channels", []),
    getSettingValue<EditablePortalSettings["service_contacts"]>("service_contacts", {
      surat: { name: "Sekretaris E-BIO", whatsapp: "", label: "CP Sekretaris" },
      desain: { name: "Departemen MEDFO", whatsapp: "", label: "CP Request Desain" },
      konsul: { name: "Departemen MEDFO", whatsapp: "", label: "CP Konsul Desain" },
      inventaris: { name: "PJ Inventaris E-BIO", whatsapp: "", label: "CP Inventaris" },
    }),
    getSettingValue<EditablePortalSettings["message_templates"]>("message_templates", {
      surat: { intro: "Halo Sekretaris E-BIO, berikut pengajuan surat baru:" },
      desain: { intro: "Halo Departemen MEDFO, berikut request desain baru:" },
      konsul: { intro: "Halo Departemen MEDFO, saya ingin mengajukan konsultasi desain:" },
      inventaris: { intro: "Halo PJ Inventaris E-BIO, berikut pengajuan peminjaman barang:" },
    }),
    getSettingValue<string[]>("reserved_slugs", [...SYSTEM_RESERVED_SLUGS]),
    getSettingValue<string[]>("blocked_domains", []),
    getSettingValue<string[]>("allowed_punycode_domains", []),
    getInventoryPolicy(),
    getRetentionPolicy(),
  ]);

  return {
    departments,
    letter_types,
    design_types,
    publication_channels,
    service_contacts,
    message_templates,
    reserved_slugs,
    blocked_domains,
    allowed_punycode_domains,
    inventory_policy,
    retention_policy,
  };
}

export async function saveAllEditableSettings(
  next: EditablePortalSettings,
  adminId: number,
): Promise<EditablePortalSettings> {
  // Always keep system reserved slugs protected
  const mergedReserved = [
    ...new Set([
      ...SYSTEM_RESERVED_SLUGS.map((s) => s.toLowerCase()),
      ...next.reserved_slugs.map((s) => s.trim().toLowerCase()).filter(Boolean),
    ]),
  ];
  const cleanedBlocked = [
    ...new Set(
      next.blocked_domains
        .map(
          (d) =>
            d
              .trim()
              .toLowerCase()
              .replace(/^https?:\/\//, "")
              .replace(/\.+$/, "")
              .replace(/^(?:www\.)+/, "")
              .split("/")[0] ?? "",
        )
        .filter(Boolean),
    ),
  ];

  const cleanedAllowedPunycode = Array.isArray(next.allowed_punycode_domains)
    ? [
        ...new Set(
          next.allowed_punycode_domains
            .map(
              (d) =>
                d
                  .trim()
                  .toLowerCase()
                  .replace(/^https?:\/\//, "")
                  .replace(/\.+$/, "")
                  .split("/")[0] ?? "",
            )
            .filter(Boolean),
        ),
      ]
    : undefined;

  const finalSettings: EditablePortalSettings = {
    ...next,
    reserved_slugs: mergedReserved,
    blocked_domains: cleanedBlocked,
    ...(cleanedAllowedPunycode !== undefined
      ? { allowed_punycode_domains: cleanedAllowedPunycode }
      : {}),
  };

  // Single atomic SQL batch upsert (avoids 11 parallel PgBouncer writes that stalled/timed out)
  await setSettingValuesBatch({
    entries: (Object.entries(finalSettings) as Array<[string, unknown]>).map(([key, value]) => ({
      key,
      value,
    })),
    updatedByAdminId: adminId,
  });

  return finalSettings;
}

export interface AdminAccountView {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  telegramUserId: number | null;
  active: boolean;
  createdAt: string;
}

export const telegramUserIdInputSchema = z.preprocess(
  (raw) => {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (trimmed === "") return null;
      if (!/^\d{1,15}$/.test(trimmed)) return Number.NaN;
      const parsed = Number(trimmed);
      return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : Number.NaN;
    }
    if (typeof raw === "number") {
      return Number.isSafeInteger(raw) && raw > 0 && String(raw).length <= 15 ? raw : Number.NaN;
    }
    return Number.NaN;
  },
  z
    .union([z.null(), z.number().int().positive("ID Telegram harus berupa angka bulat positif.")])
    .optional(),
);

export async function listAdminAccounts(): Promise<AdminAccountView[]> {
  const rows = await getDb().select().from(admins).orderBy(asc(admins.createdAt));
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    role: r.role,
    telegramUserId: r.telegramUserId ?? null,
    active: r.active,
    createdAt: r.createdAt.toISOString(),
  }));
}

export const createAdminAccountSchema = z.object({
  email: safeZodText(z.string().email("Format email Google tidak valid.").max(160)),
  name: safeZodText(z.string().min(2, "Nama pengurus minimal 2 karakter.").max(100)),
  role: z.enum(["admin", "operator"]).default("operator"),
  telegramUserId: telegramUserIdInputSchema,
});

export async function createAdminAccount(params: {
  email: string;
  name: string;
  role: AdminRole;
  telegramUserId?: number | null;
}): Promise<
  { ok: true; admin: AdminAccountView } | { ok: false; status: number; message: string }
> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const telegramUserId = params.telegramUserId ?? null;
  const db = getDb();

  const [existing] = await db
    .select({ id: admins.id })
    .from(admins)
    .where(sql`lower(${admins.email}) = ${normalizedEmail}`)
    .limit(1);

  if (existing) {
    return {
      ok: false,
      status: 409,
      message: "Email tersebut sudah terdaftar di daftar pengurus.",
    };
  }

  if (telegramUserId !== null) {
    const [existingTg] = await db
      .select({ id: admins.id })
      .from(admins)
      .where(eq(admins.telegramUserId, telegramUserId))
      .limit(1);
    if (existingTg) {
      return {
        ok: false,
        status: 409,
        message: "ID Telegram tersebut sudah digunakan oleh pengurus lain.",
      };
    }
  }

  let inserted: typeof admins.$inferSelect | undefined;
  try {
    const [row] = await db
      .insert(admins)
      .values({
        email: normalizedEmail,
        name: params.name.trim(),
        role: params.role,
        telegramUserId,
        active: true,
      })
      .returning();
    inserted = row;
  } catch (error: unknown) {
    if (getPgErrorCode(error) === "23505") {
      return {
        ok: false,
        status: 409,
        message: "Email atau ID Telegram tersebut sudah terdaftar di daftar pengurus.",
      };
    }
    throw error;
  }

  if (!inserted) {
    return { ok: false, status: 500, message: "Gagal menambahkan pengurus baru." };
  }

  invalidateAdminWhitelistCache();

  return {
    ok: true,
    admin: {
      id: inserted.id,
      email: inserted.email,
      name: inserted.name,
      role: inserted.role,
      telegramUserId: inserted.telegramUserId ?? null,
      active: inserted.active,
      createdAt: inserted.createdAt.toISOString(),
    },
  };
}

interface LockedAdminRow {
  id: number | string;
  role: AdminRole;
  active: boolean;
}

const LAST_ACTIVE_ADMIN_ERROR = "Minimal harus tersisa 1 Admin aktif agar panel tidak terkunci.";

export async function updateAdminAccount(params: {
  targetId: number;
  actingAdminId: number;
  name?: string;
  role?: AdminRole;
  active?: boolean;
  telegramUserId?: number | null;
}): Promise<
  { ok: true; admin: AdminAccountView } | { ok: false; status: number; message: string }
> {
  if (params.targetId === params.actingAdminId) {
    if (params.active === false) {
      return {
        ok: false,
        status: 400,
        message: "Kamu tidak bisa menonaktifkan akunmu sendiri.",
      };
    }
    if (params.role === "operator") {
      return {
        ok: false,
        status: 400,
        message: "Kamu tidak bisa menurunkan peran akunmu sendiri dari Admin.",
      };
    }
  }

  const db = getDb();
  const outcome = await db.transaction(async (tx) => {
    // Lock all active super-admins plus target row in deterministic ascending ID order (`FOR UPDATE`)
    // so concurrent deactivate/demote/delete requests cannot race to leave 0 active super-admins.
    const lockedRows = (await tx.execute(sql`
      select id, role, active
      from public.admins
      where (active = true and role = 'admin') or id = ${params.targetId}
      order by id asc
      for update
    `)) as unknown as LockedAdminRow[];

    const target = lockedRows.find((row) => Number(row.id) === params.targetId);
    if (!target) {
      return { ok: false as const, status: 404, message: "Akun pengurus tidak ditemukan." };
    }

    const activeSuperAdminCount = lockedRows.filter(
      (row) => row.active && row.role === "admin",
    ).length;

    const targetIsActiveSuperAdmin = target.active && target.role === "admin";
    const nextActive = params.active ?? target.active;
    const nextRole = params.role ?? target.role;
    const removesActiveSuperAdmin =
      targetIsActiveSuperAdmin && (!nextActive || nextRole !== "admin");

    if (removesActiveSuperAdmin && activeSuperAdminCount <= 1) {
      return { ok: false as const, status: 400, message: LAST_ACTIVE_ADMIN_ERROR };
    }

    if (params.telegramUserId !== undefined && params.telegramUserId !== null) {
      const [dupTg] = await tx
        .select({ id: admins.id })
        .from(admins)
        .where(
          and(
            eq(admins.telegramUserId, params.telegramUserId),
            sql`${admins.id} <> ${params.targetId}`,
          ),
        )
        .limit(1);
      if (dupTg) {
        return {
          ok: false as const,
          status: 409,
          message: "ID Telegram tersebut sudah digunakan oleh pengurus lain.",
        };
      }
    }

    let updated: typeof admins.$inferSelect | undefined;
    try {
      const [row] = await tx
        .update(admins)
        .set({
          ...(params.name !== undefined ? { name: params.name.trim() } : {}),
          ...(params.role !== undefined ? { role: params.role } : {}),
          ...(params.active !== undefined ? { active: params.active } : {}),
          ...(params.telegramUserId !== undefined ? { telegramUserId: params.telegramUserId } : {}),
          updatedAt: sql`now()`,
        })
        .where(eq(admins.id, params.targetId))
        .returning();
      updated = row;
    } catch (error: unknown) {
      if (getPgErrorCode(error) === "23505") {
        return {
          ok: false as const,
          status: 409,
          message: "ID Telegram tersebut sudah digunakan oleh pengurus lain.",
        };
      }
      throw error;
    }

    if (!updated) {
      return { ok: false as const, status: 404, message: "Akun pengurus tidak ditemukan." };
    }

    return {
      ok: true as const,
      admin: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        telegramUserId: updated.telegramUserId ?? null,
        active: updated.active,
        createdAt: updated.createdAt.toISOString(),
      },
    };
  });

  if (!outcome.ok) {
    return outcome;
  }

  invalidateAdminWhitelistCache();
  return outcome;
}

export async function deleteAdminAccount(params: {
  targetId: number;
  actingAdminId: number;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  if (params.targetId === params.actingAdminId) {
    return {
      ok: false,
      status: 400,
      message: "Kamu tidak bisa menghapus akunmu sendiri agar tidak terkunci dari Admin Panel.",
    };
  }

  const db = getDb();
  const outcome = await db.transaction(async (tx) => {
    const lockedRows = (await tx.execute(sql`
      select id, role, active
      from public.admins
      where (active = true and role = 'admin') or id = ${params.targetId}
      order by id asc
      for update
    `)) as unknown as LockedAdminRow[];

    const target = lockedRows.find((row) => Number(row.id) === params.targetId);
    if (!target) {
      return { ok: false as const, status: 404, message: "Akun pengurus tidak ditemukan." };
    }

    const activeSuperAdminCount = lockedRows.filter(
      (row) => row.active && row.role === "admin",
    ).length;

    if (target.active && target.role === "admin" && activeSuperAdminCount <= 1) {
      return { ok: false as const, status: 400, message: LAST_ACTIVE_ADMIN_ERROR };
    }

    const [deleted] = await tx
      .delete(admins)
      .where(eq(admins.id, params.targetId))
      .returning({ id: admins.id });

    if (!deleted) {
      return { ok: false as const, status: 404, message: "Akun pengurus tidak ditemukan." };
    }

    return { ok: true as const };
  });

  if (!outcome.ok) {
    return outcome;
  }

  invalidateAdminWhitelistCache();
  return { ok: true };
}
