import crypto from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getPgErrorCode } from "@/db/errors";
import {
  inventoryItems,
  loanItems,
  loans,
  telegramNotifications,
  ticketCounters,
  ticketEvents,
  tickets,
  type TicketRow,
} from "@/db/schema";
import { isValidCalendarDate } from "@/lib/date-utils";
import { logSafeError } from "@/lib/safe-log";
import { getSettingValue, setSettingValue } from "@/lib/settings";
import {
  getTodayWibDateString,
  isDateInPastWib,
  normalizeIndonesianPhone,
} from "@/modules/forms/validators";
import {
  enqueueNewTicketTelegramNotification,
  getTelegramRouting,
  processTelegramRetryQueue,
} from "@/modules/telegram/queue";
import {
  formatLoanApprovedEventNote,
  formatLoanCancelledEventNote,
  formatLoanReturnConfirmedEventNote,
  REQUESTER_RETURN_EVENT_NOTE,
} from "@/modules/tickets/event-notes";
import { buildWhatsAppLink, type WhatsAppLinkPayload } from "@/modules/tickets/message-template";
import {
  formatTicketCode,
  getServiceContact,
  getServiceMessageIntro,
} from "@/modules/tickets/service";
import { getTicketStatusForLoanStatus } from "@/modules/tickets/status";
import {
  buildPublicTrackingPath,
  formatPublicTrackingCode,
  generatePublicTrackingToken,
} from "@/modules/tickets/tracking-token";
import {
  SERVICE_PREFIX_MAP,
  type ItemCondition,
  type LoanStatus,
  type TicketStatus,
} from "@/types";
import {
  computeAvailableStock,
  computeEffectiveLoanStatus,
  countInclusiveDays,
  formatInventoryWhatsAppMessage,
  formatOverdueReminderTelegramBatches,
  OVERDUE_REMINDER_BATCH_SIZE,
} from "./availability";
import { deleteCatalogPhoto, getCatalogPhotoPublicUrl } from "./storage";
import {
  DEFAULT_INVENTORY_POLICY,
  type AdminLoanView,
  type CatalogItemView,
  type InventoryPolicy,
  type LoanItemSummary,
  type PublicLoanView,
} from "./types";

export async function getInventoryPolicy(): Promise<InventoryPolicy> {
  const raw = await getSettingValue<Partial<InventoryPolicy>>(
    "inventory_policy",
    DEFAULT_INVENTORY_POLICY,
  );
  return {
    requireApproval: Boolean(raw?.requireApproval ?? DEFAULT_INVENTORY_POLICY.requireApproval),
    maxLoanDays:
      typeof raw?.maxLoanDays === "number" && raw.maxLoanDays >= 1
        ? raw.maxLoanDays
        : DEFAULT_INVENTORY_POLICY.maxLoanDays,
    reminderHourWib:
      typeof raw?.reminderHourWib === "number"
        ? raw.reminderHourWib
        : DEFAULT_INVENTORY_POLICY.reminderHourWib,
  };
}

export async function saveInventoryPolicy(
  policy: InventoryPolicy,
  updatedByAdminId: number,
): Promise<void> {
  await setSettingValue({
    key: "inventory_policy",
    value: policy,
    updatedByAdminId,
  });
}

/**
 * Builds the SQL overlap predicate for active stock reservations:
 * - Active `borrowed` and `pending_approval` loans reserve `[borrow_date, due_date]`.
 * - Overdue unreturned `borrowed` loans (`due_date < todayWib`) remain open-ended and
 *   keep reserving stock for all dates `>= borrow_date` until returned or cancelled.
 */
function buildActiveReservationOverlapCondition(params: {
  rangeStart: string;
  rangeEnd: string;
  todayWib: string;
}) {
  return and(
    inArray(loans.status, ["borrowed", "pending_approval"]),
    sql`${loans.borrowDate} <= ${params.rangeEnd}::date`,
    sql`(${loans.dueDate} >= ${params.rangeStart}::date or (${loans.status} = 'borrowed' and ${loans.dueDate} < ${params.todayWib}::date))`,
  );
}

/**
 * Lists catalog items along with dynamically calculated reserved/available stock
 * for the requested `[borrowDate, dueDate]` range.
 */
export async function listCatalogWithAvailability(params?: {
  borrowDate?: string;
  dueDate?: string;
  includeInactive?: boolean;
}): Promise<CatalogItemView[]> {
  const db = getDb();
  const todayWib = getTodayWibDateString();
  const rangeStart =
    params?.borrowDate && isValidCalendarDate(params.borrowDate) ? params.borrowDate : todayWib;
  const rangeEnd =
    params?.dueDate && isValidCalendarDate(params.dueDate) && params.dueDate >= rangeStart
      ? params.dueDate
      : rangeStart;

  const items = await db
    .select()
    .from(inventoryItems)
    .where(params?.includeInactive ? undefined : eq(inventoryItems.active, true))
    .orderBy(asc(inventoryItems.category), asc(inventoryItems.name));

  if (items.length === 0) return [];

  // Aggregate active/pending overlapping reservations (including overdue unreturned loans)
  const overlappingRows = await db
    .select({
      itemId: loanItems.itemId,
      reservedQty: sql<number>`coalesce(sum(${loanItems.qty}), 0)::int`,
    })
    .from(loanItems)
    .innerJoin(loans, eq(loanItems.loanId, loans.id))
    .where(buildActiveReservationOverlapCondition({ rangeStart, rangeEnd, todayWib }))
    .groupBy(loanItems.itemId);

  const reservedByItem = new Map<number, number>();
  for (const row of overlappingRows) {
    reservedByItem.set(row.itemId, Number(row.reservedQty));
  }

  return items.map((item) => {
    const reserved = reservedByItem.get(item.id) ?? 0;
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      description: item.description,
      storageLocation: item.storageLocation,
      stockTotal: item.stockTotal,
      stockReserved: reserved,
      stockAvailable: computeAvailableStock(item.stockTotal, reserved),
      photoPath: item.photoPath,
      photoUrl: getCatalogPhotoPublicUrl(item.photoPath),
      condition: item.condition,
      active: item.active,
    };
  });
}

export async function createInventoryItem(params: {
  name: string;
  category: string;
  description?: string;
  storageLocation?: string;
  stockTotal: number;
  condition: ItemCondition;
  active: boolean;
  photoPath?: string | null;
}): Promise<CatalogItemView> {
  const db = getDb();
  const [created] = await db
    .insert(inventoryItems)
    .values({
      name: params.name.trim(),
      category: params.category.trim(),
      description: params.description?.trim() || null,
      storageLocation: params.storageLocation?.trim() || null,
      stockTotal: params.stockTotal,
      condition: params.condition,
      active: params.active,
      photoPath: params.photoPath ?? null,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to insert inventory item.");
  }

  return {
    id: created.id,
    name: created.name,
    category: created.category,
    description: created.description,
    storageLocation: created.storageLocation,
    stockTotal: created.stockTotal,
    stockReserved: 0,
    stockAvailable: created.stockTotal,
    photoPath: created.photoPath,
    photoUrl: getCatalogPhotoPublicUrl(created.photoPath),
    condition: created.condition,
    active: created.active,
  };
}

export async function doesInventoryItemExist(itemId: number): Promise<boolean> {
  const db = getDb();
  const [existing] = await db
    .select({ id: inventoryItems.id })
    .from(inventoryItems)
    .where(eq(inventoryItems.id, itemId))
    .limit(1);
  return Boolean(existing);
}

export async function updateInventoryItem(
  itemId: number,
  patch: {
    name?: string;
    category?: string;
    description?: string;
    storageLocation?: string;
    stockTotal?: number;
    condition?: ItemCondition;
    active?: boolean;
    photoPath?: string | null;
  },
): Promise<CatalogItemView | null> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.id, itemId))
    .limit(1);

  if (!existing) return null;

  const [updated] = await db
    .update(inventoryItems)
    .set({
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.category !== undefined ? { category: patch.category.trim() } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() || null } : {}),
      ...(patch.storageLocation !== undefined
        ? { storageLocation: patch.storageLocation.trim() || null }
        : {}),
      ...(patch.stockTotal !== undefined ? { stockTotal: patch.stockTotal } : {}),
      ...(patch.condition !== undefined ? { condition: patch.condition } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
      ...(patch.photoPath !== undefined ? { photoPath: patch.photoPath } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(inventoryItems.id, itemId))
    .returning();

  if (!updated) return null;

  // Clean up old photo if replaced or removed
  if (
    patch.photoPath !== undefined &&
    existing.photoPath &&
    existing.photoPath !== patch.photoPath
  ) {
    await deleteCatalogPhoto(existing.photoPath);
  }

  return {
    id: updated.id,
    name: updated.name,
    category: updated.category,
    description: updated.description,
    storageLocation: updated.storageLocation,
    stockTotal: updated.stockTotal,
    stockReserved: 0,
    stockAvailable: updated.stockTotal,
    photoPath: updated.photoPath,
    photoUrl: getCatalogPhotoPublicUrl(updated.photoPath),
    condition: updated.condition,
    active: updated.active,
  };
}

/**
 * Deletes a catalog item if it has never been referenced in `loan_items`.
 * Otherwise returns a friendly explanation guiding the admin to deactivate it instead.
 */
export async function deleteInventoryItem(
  itemId: number,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.id, itemId))
    .limit(1);

  if (!existing) {
    return { ok: false, status: 404, message: "Barang tidak ditemukan di katalog." };
  }

  const [usageRow] = await db
    .select({ usageCount: sql<number>`count(*)::int` })
    .from(loanItems)
    .where(eq(loanItems.itemId, itemId));

  if (Number(usageRow?.usageCount ?? 0) > 0) {
    return {
      ok: false,
      status: 409,
      message:
        "Barang ini sudah tercatat dalam riwayat peminjaman sehingga tidak bisa dihapus permanen. Ubah statusnya menjadi Nonaktif agar tidak muncul di katalog publik.",
    };
  }

  try {
    await db.delete(inventoryItems).where(eq(inventoryItems.id, itemId));
  } catch (error: unknown) {
    if (getPgErrorCode(error) === "23503") {
      return {
        ok: false,
        status: 409,
        message:
          "Barang ini sudah tercatat dalam riwayat peminjaman sehingga tidak bisa dihapus permanen. Ubah statusnya menjadi Nonaktif agar tidak muncul di katalog publik.",
      };
    }
    throw error;
  }
  if (existing.photoPath) {
    await deleteCatalogPhoto(existing.photoPath);
  }

  return { ok: true };
}

export interface CreateInventoryLoanResult {
  loanId: number;
  ticket: {
    id: number;
    code: string;
    status: "baru" | "diproses";
    loanStatus: LoanStatus;
    purpose: string;
    department: string;
    borrowDate: string;
    dueDate: string;
    items: LoanItemSummary[];
  };
  publicTrackingCode: string;
  trackingPath: string;
  trackingUrl: string;
  cpName: string;
  whatsapp: WhatsAppLinkPayload;
  telegramNotificationId?: number;
}

/**
 * Atomically books one or more inventory items for `[borrowDate, dueDate]`.
 * Uses `SELECT ... FOR UPDATE` row locks ordered by `item.id` to prevent race-condition
 * overbooking and deadlocks, then issues a 1-to-1 `INV-*` ticket.
 */
export async function createInventoryLoan(params: {
  department: string;
  purpose: string;
  borrowDate: string;
  dueDate: string;
  borrowerName: string;
  borrowerContact: string;
  note?: string;
  items: Array<{ itemId: number; qty: number }>;
  origin: string;
}): Promise<
  | { ok: true; result: CreateInventoryLoanResult }
  | { ok: false; status: number; message: string; field?: string }
> {
  // Normalize phone
  const phone = normalizeIndonesianPhone(params.borrowerContact);
  if (!phone.valid) {
    return { ok: false, status: 400, field: "borrowerContact", message: phone.message };
  }

  // Date rules
  if (isDateInPastWib(params.borrowDate)) {
    return {
      ok: false,
      status: 400,
      field: "borrowDate",
      message: "Tanggal peminjaman tidak boleh di masa lalu.",
    };
  }
  if (params.dueDate < params.borrowDate) {
    return {
      ok: false,
      status: 400,
      field: "dueDate",
      message: "Tanggal kembali tidak boleh lebih awal dari tanggal pinjam.",
    };
  }

  const policy = await getInventoryPolicy();
  const durationDays = countInclusiveDays(params.borrowDate, params.dueDate);
  if (durationDays > policy.maxLoanDays) {
    return {
      ok: false,
      status: 400,
      field: "dueDate",
      message: `Durasi peminjaman maksimal ${policy.maxLoanDays} hari. Hubungi PJ Inventaris jika membutuhkan waktu lebih lama.`,
    };
  }

  // Merge duplicate itemIds and sort ascending by id to prevent Postgres deadlocks under row locking
  const qtyByItem = new Map<number, number>();
  for (const item of params.items) {
    qtyByItem.set(item.itemId, (qtyByItem.get(item.itemId) ?? 0) + item.qty);
  }
  const sortedItemIds = [...qtyByItem.keys()].sort((a, b) => a - b);

  const db = getDb();
  const loanStatus: LoanStatus = policy.requireApproval ? "pending_approval" : "borrowed";
  const ticketStatus = getTicketStatusForLoanStatus(loanStatus) as "baru" | "diproses";

  type LockedItemRow = {
    id: number;
    name: string;
    stock_total: number;
    active: boolean;
  };

  type TxResult =
    | { ok: false; status: number; message: string }
    | {
        ok: true;
        loanId: number;
        ticket: typeof tickets.$inferSelect;
        itemSummaries: LoanItemSummary[];
      };

  const txResult: TxResult = await db.transaction(async (tx) => {
    // 1. Lock requested catalog rows in deterministic ascending ID order (`FOR UPDATE`)
    const lockedRows = (await tx.execute(sql`
      select id, name, stock_total, active
      from public.inventory_items
      where id = any(array[${sql.join(
        sortedItemIds.map((id) => sql`${id}::bigint`),
        sql`, `,
      )}])
      order by id asc
      for update
    `)) as unknown as LockedItemRow[];

    const lockedMap = new Map<number, LockedItemRow>();
    for (const row of lockedRows) {
      lockedMap.set(Number(row.id), row);
    }

    for (const id of sortedItemIds) {
      const found = lockedMap.get(id);
      if (!found || !found.active) {
        return {
          ok: false,
          status: 400,
          message: "Salah satu barang yang dipilih sudah tidak tersedia di katalog.",
        };
      }
    }

    // 2. Compute overlapping active/pending reservations (including overdue unreturned loans) while holding locks
    const todayWib = getTodayWibDateString();
    const overlapRows = await tx
      .select({
        itemId: loanItems.itemId,
        reservedQty: sql<number>`coalesce(sum(${loanItems.qty}), 0)::int`,
      })
      .from(loanItems)
      .innerJoin(loans, eq(loanItems.loanId, loans.id))
      .where(
        and(
          inArray(loanItems.itemId, sortedItemIds),
          buildActiveReservationOverlapCondition({
            rangeStart: params.borrowDate,
            rangeEnd: params.dueDate,
            todayWib,
          }),
        ),
      )
      .groupBy(loanItems.itemId);

    const reservedMap = new Map<number, number>();
    for (const row of overlapRows) {
      reservedMap.set(row.itemId, Number(row.reservedQty));
    }

    const itemSummaries: LoanItemSummary[] = [];
    for (const id of sortedItemIds) {
      const item = lockedMap.get(id)!;
      const requested = qtyByItem.get(id) ?? 0;
      const reserved = reservedMap.get(id) ?? 0;
      const available = computeAvailableStock(Number(item.stock_total), reserved);

      if (requested > available) {
        return {
          ok: false,
          status: 409,
          message:
            available === 0
              ? `Stok "${item.name}" sudah habis dipinjam pada rentang tanggal tersebut.`
              : `Stok "${item.name}" pada rentang tanggal tersebut hanya tersisa ${available} unit (kamu meminta ${requested}).`,
        };
      }

      itemSummaries.push({ itemId: id, itemName: item.name, qty: requested });
    }

    // 3. Increment `INV` ticket counter atomically
    const [counter] = await tx
      .insert(ticketCounters)
      .values({
        service: "inventaris",
        prefix: SERVICE_PREFIX_MAP.inventaris,
        lastNumber: 1,
      })
      .onConflictDoUpdate({
        target: ticketCounters.service,
        set: {
          lastNumber: sql`${ticketCounters.lastNumber} + 1`,
          updatedAt: sql`now()`,
        },
      })
      .returning({
        prefix: ticketCounters.prefix,
        lastNumber: ticketCounters.lastNumber,
      });

    if (!counter) {
      throw new Error("Failed to increment inventaris counter.");
    }

    const code = formatTicketCode(counter.prefix, counter.lastNumber);

    // 4. Insert unified `INV-*` ticket with cryptographic `public_token` (F-15)
    let createdTicket: TicketRow | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      const publicToken = generatePublicTrackingToken();
      try {
        const [inserted] = await tx.transaction(async (sp) =>
          sp
            .insert(tickets)
            .values({
              code,
              publicToken,
              service: "inventaris",
              status: ticketStatus,
              title: params.purpose.trim(),
              department: params.department.trim(),
              payload: {
                purpose: params.purpose.trim(),
                borrowDate: params.borrowDate,
                dueDate: params.dueDate,
                items: itemSummaries,
                note: params.note?.trim() || "",
                requireApproval: policy.requireApproval,
              },
              requesterName: params.borrowerName.trim(),
              requesterContact: phone.normalized,
              dueDate: params.dueDate,
            })
            .returning(),
        );
        createdTicket = inserted;
        break;
      } catch (err) {
        if (getPgErrorCode(err) === "23505" && attempt < 4) {
          continue;
        }
        throw err;
      }
    }

    if (!createdTicket) {
      throw new Error("Failed to insert inventaris ticket.");
    }

    // 5. Insert loan + multi-item rows
    const [createdLoan] = await tx
      .insert(loans)
      .values({
        ticketId: createdTicket.id,
        borrowerName: params.borrowerName.trim(),
        borrowerContact: phone.normalized,
        department: params.department.trim(),
        purpose: params.purpose.trim(),
        borrowDate: params.borrowDate,
        dueDate: params.dueDate,
        note: params.note?.trim() || null,
        status: loanStatus,
      })
      .returning({ id: loans.id });

    if (!createdLoan) {
      throw new Error("Failed to insert loan header.");
    }

    await tx.insert(loanItems).values(
      itemSummaries.map((item) => ({
        loanId: createdLoan.id,
        itemId: item.itemId,
        qty: item.qty,
      })),
    );

    // 6. Insert public neutral-actor event (DEC-009)
    await tx.insert(ticketEvents).values({
      ticketId: createdTicket.id,
      type: "created",
      toStatus: ticketStatus,
      actorType: "requester",
      actorName: "Peminta",
      note: policy.requireApproval
        ? `Pengajuan peminjaman ${itemSummaries.length} jenis barang menunggu persetujuan PJ Inventaris.`
        : `Peminjaman ${itemSummaries.length} jenis barang tercatat aktif dan berstatus Dipinjam.`,
      isPublic: true,
    });

    return {
      ok: true,
      loanId: createdLoan.id,
      ticket: createdTicket,
      itemSummaries,
    };
  });

  if (!txResult.ok) {
    return txResult;
  }

  const cleanOrigin = params.origin.replace(/\/$/, "");
  const publicTrackingCode = formatPublicTrackingCode(
    txResult.ticket.code,
    txResult.ticket.publicToken,
  );
  const trackingPath = buildPublicTrackingPath(txResult.ticket.code, txResult.ticket.publicToken);
  const trackingUrl = `${cleanOrigin}${trackingPath}`;

  const [contact, intro] = await Promise.all([
    getServiceContact("inventaris"),
    getServiceMessageIntro("inventaris"),
  ]);

  const { fullMessage, compactMessage } = formatInventoryWhatsAppMessage({
    code: txResult.ticket.code,
    department: params.department.trim(),
    purpose: params.purpose.trim(),
    borrowDate: params.borrowDate,
    dueDate: params.dueDate,
    borrowerName: params.borrowerName.trim(),
    borrowerContact: phone.normalized,
    items: txResult.itemSummaries,
    note: params.note,
    requireApproval: policy.requireApproval,
    trackingUrl,
    intro,
  });

  const whatsapp = buildWhatsAppLink({
    cpWhatsapp: contact.whatsapp,
    fullMessage,
    compactMessage,
  });

  let telegramNotificationId: number | undefined;
  try {
    const queued = await enqueueNewTicketTelegramNotification({
      ticket: txResult.ticket,
      origin: cleanOrigin,
    });
    if (queued.enqueued) {
      telegramNotificationId = queued.notificationId;
    }
  } catch (err) {
    logSafeError("[createInventoryLoan] Failed to enqueue Telegram notification:", err);
  }

  return {
    ok: true,
    result: {
      loanId: txResult.loanId,
      ticket: {
        id: txResult.ticket.id,
        code: txResult.ticket.code,
        status: ticketStatus,
        loanStatus,
        purpose: params.purpose.trim(),
        department: params.department.trim(),
        borrowDate: params.borrowDate,
        dueDate: params.dueDate,
        items: txResult.itemSummaries,
      },
      publicTrackingCode,
      trackingPath,
      trackingUrl,
      cpName: contact.name,
      whatsapp,
      telegramNotificationId,
    },
  };
}

export const RETURN_VERIFICATION_FAILED_MESSAGE =
  "Kode tiket, 4 digit terakhir nomor WA, atau status peminjaman tidak cocok. Pastikan data benar dan barang masih berstatus Dipinjam.";

export function matchesPhoneLast4(
  storedContact: string | null | undefined,
  providedLast4: string,
): boolean {
  if (!/^\d{4}$/.test(providedLast4)) return false;
  const digits = (storedContact ?? "").replace(/\D/g, "");
  if (digits.length < 4) return false;
  const actual = Buffer.from(digits.slice(-4), "utf8");
  const expected = Buffer.from(providedLast4, "utf8");
  return crypto.timingSafeEqual(actual, expected);
}

/**
 * Pre-upload verification for public return submission (D2):
 * checks loan existence, active `borrowed` status, ticket code `INV-XXXX`, optional `loanId`,
 * and last 4 digits of borrower WA. Uses a uniform error message to avoid leaking ticket existence.
 */
export async function verifyInventoryReturnEligibility(params: {
  loanId?: number;
  ticketCode: string;
  phoneLast4: string;
}): Promise<
  { ok: true; loanId: number; ticketCode: string } | { ok: false; status: number; message: string }
> {
  const normalizedCode = params.ticketCode.trim().toUpperCase();
  const normalizedLast4 = params.phoneLast4.trim();

  const db = getDb();
  const whereClause =
    params.loanId !== undefined
      ? and(eq(loans.id, params.loanId), eq(tickets.code, normalizedCode))
      : eq(tickets.code, normalizedCode);

  const [row] = await db
    .select({
      id: loans.id,
      status: loans.status,
      borrowerContact: loans.borrowerContact,
      ticketCode: tickets.code,
    })
    .from(loans)
    .innerJoin(tickets, eq(loans.ticketId, tickets.id))
    .where(whereClause)
    .limit(1);

  if (
    !row ||
    row.status !== "borrowed" ||
    !matchesPhoneLast4(row.borrowerContact, normalizedLast4)
  ) {
    return { ok: false, status: 400, message: RETURN_VERIFICATION_FAILED_MESSAGE };
  }

  return { ok: true, loanId: row.id, ticketCode: row.ticketCode };
}

interface LockedLoanTicketRow {
  id: number | string;
  ticket_id: number | string;
  status: LoanStatus;
  borrower_contact: string | null;
  ticket_code: string;
  ticket_public_token: string;
  ticket_status: "baru" | "diproses" | "selesai" | "ditolak" | "dibatalkan";
}

/**
 * Completes a public return submission with an uploaded private proof photo path.
 * Uses `SELECT ... FOR UPDATE OF l, t` and `.returning()` to serialize double-clicks and
 * concurrent admin actions so at most one transition wins with zero duplicate events.
 */
export async function completeInventoryReturn(params: {
  loanId: number;
  ticketCode: string;
  phoneLast4: string;
  returnPhotoPath: string;
  returnConditionNote?: string;
}): Promise<
  | { ok: true; ticketCode: string; loanId: number; trackingPath: string }
  | { ok: false; status: number; message: string }
> {
  const normalizedCode = params.ticketCode.trim().toUpperCase();
  const normalizedLast4 = params.phoneLast4.trim();
  const db = getDb();

  return db.transaction(async (tx) => {
    const lockedRows = (await tx.execute(sql`
      select
        l.id,
        l.ticket_id,
        l.status,
        l.borrower_contact,
        t.code as ticket_code,
        t.public_token as ticket_public_token,
        t.status as ticket_status
      from public.loans l
      inner join public.tickets t on t.id = l.ticket_id
      where l.id = ${params.loanId}
      for update of l, t
    `)) as unknown as LockedLoanTicketRow[];

    const loanRow = lockedRows[0];
    if (
      !loanRow ||
      loanRow.status !== "borrowed" ||
      loanRow.ticket_code !== normalizedCode ||
      !matchesPhoneLast4(loanRow.borrower_contact, normalizedLast4)
    ) {
      return {
        ok: false,
        status: 409,
        message: RETURN_VERIFICATION_FAILED_MESSAGE,
      };
    }

    const loanId = Number(loanRow.id);
    const ticketId = Number(loanRow.ticket_id);

    const [updatedLoan] = await tx
      .update(loans)
      .set({
        status: "returned",
        returnedAt: sql`now()`,
        returnPhotoPath: params.returnPhotoPath,
        returnConditionNote: params.returnConditionNote?.trim() || null,
        updatedAt: sql`now()`,
      })
      .where(and(eq(loans.id, loanId), eq(loans.status, "borrowed")))
      .returning({ id: loans.id });

    if (!updatedLoan) {
      return {
        ok: false,
        status: 409,
        message: RETURN_VERIFICATION_FAILED_MESSAGE,
      };
    }

    const syncedTicketStatus = getTicketStatusForLoanStatus("returned");
    await tx
      .update(tickets)
      .set({
        status: syncedTicketStatus,
        completedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(eq(tickets.id, ticketId));

    // D8 / D9 / NEW-03: Public return event MUST stay strictly neutral — `returnConditionNote`
    // lives only in `loans.return_condition_note` (private to admins & cleared at 180 days).
    await tx.insert(ticketEvents).values({
      ticketId,
      type: "status_changed",
      fromStatus: loanRow.ticket_status,
      toStatus: syncedTicketStatus,
      actorType: "requester",
      actorName: "Peminta",
      note: REQUESTER_RETURN_EVENT_NOTE,
      isPublic: true,
    });

    return {
      ok: true,
      ticketCode: loanRow.ticket_code,
      loanId,
      trackingPath: buildPublicTrackingPath(loanRow.ticket_code, loanRow.ticket_public_token),
    };
  });
}

/**
 * Admin lifecycle actions on a loan: approve, mark_returned, or cancel.
 * Uses `SELECT ... FOR UPDATE OF l, t` + status-guarded `.returning()` so concurrent
 * `mark_returned` vs `cancel` vs public returns have strictly one winner.
 */
export async function adminUpdateLoanStatus(params: {
  loanId: number;
  action: "approve" | "mark_returned" | "cancel";
  adminId: number;
  adminName: string;
  note?: string;
}): Promise<
  | { ok: true; ticketCode: string; newLoanStatus: LoanStatus }
  | { ok: false; status: number; message: string }
> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const lockedRows = (await tx.execute(sql`
      select
        l.id,
        l.ticket_id,
        l.status,
        l.borrower_contact,
        t.code as ticket_code,
        t.status as ticket_status
      from public.loans l
      inner join public.tickets t on t.id = l.ticket_id
      where l.id = ${params.loanId}
      for update of l, t
    `)) as unknown as LockedLoanTicketRow[];

    const loanRow = lockedRows[0];
    if (!loanRow) {
      return { ok: false, status: 404, message: "Data peminjaman tidak ditemukan." };
    }

    const loanId = Number(loanRow.id);
    const ticketId = Number(loanRow.ticket_id);

    if (params.action === "approve") {
      if (loanRow.status !== "pending_approval") {
        return {
          ok: false,
          status: 409,
          message: "Hanya peminjaman berstatus Menunggu Persetujuan yang bisa disetujui.",
        };
      }
      const [updatedLoan] = await tx
        .update(loans)
        .set({ status: "borrowed", updatedAt: sql`now()` })
        .where(and(eq(loans.id, loanId), eq(loans.status, "pending_approval")))
        .returning({ id: loans.id });

      if (!updatedLoan) {
        return {
          ok: false,
          status: 409,
          message: "Status peminjaman baru saja diperbarui oleh transaksi lain.",
        };
      }

      const approvedTicketStatus = getTicketStatusForLoanStatus("borrowed");
      await tx
        .update(tickets)
        .set({
          status: approvedTicketStatus,
          assignedTo: params.adminId,
          assignedName: params.adminName,
          updatedAt: sql`now()`,
        })
        .where(eq(tickets.id, ticketId));
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "status_changed",
        fromStatus: loanRow.ticket_status,
        toStatus: approvedTicketStatus,
        actorType: "admin",
        actorAdminId: params.adminId,
        actorName: params.adminName,
        note: formatLoanApprovedEventNote(params.adminName),
        isPublic: true,
      });
      if (params.note?.trim()) {
        await tx.insert(ticketEvents).values({
          ticketId,
          type: "internal_note",
          fromStatus: approvedTicketStatus,
          toStatus: approvedTicketStatus,
          actorType: "admin",
          actorAdminId: params.adminId,
          actorName: params.adminName,
          note: params.note.trim(),
          isPublic: false,
        });
      }
      return { ok: true, ticketCode: loanRow.ticket_code, newLoanStatus: "borrowed" };
    }

    if (params.action === "mark_returned") {
      if (loanRow.status !== "borrowed") {
        return {
          ok: false,
          status: 409,
          message: "Hanya peminjaman aktif (Dipinjam) yang bisa ditandai dikembalikan.",
        };
      }
      const [updatedLoan] = await tx
        .update(loans)
        .set({
          status: "returned",
          returnedAt: sql`now()`,
          returnConditionNote: params.note?.trim() || null,
          updatedAt: sql`now()`,
        })
        .where(and(eq(loans.id, loanId), eq(loans.status, "borrowed")))
        .returning({ id: loans.id });

      if (!updatedLoan) {
        return {
          ok: false,
          status: 409,
          message: "Status peminjaman baru saja diperbarui oleh transaksi lain.",
        };
      }

      const returnedTicketStatus = getTicketStatusForLoanStatus("returned");
      await tx
        .update(tickets)
        .set({
          status: returnedTicketStatus,
          assignedTo: params.adminId,
          assignedName: params.adminName,
          completedAt: sql`now()`,
          updatedAt: sql`now()`,
        })
        .where(eq(tickets.id, ticketId));
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "status_changed",
        fromStatus: loanRow.ticket_status,
        toStatus: returnedTicketStatus,
        actorType: "admin",
        actorAdminId: params.adminId,
        actorName: params.adminName,
        note: formatLoanReturnConfirmedEventNote(params.adminName),
        isPublic: true,
      });
      if (params.note?.trim()) {
        await tx.insert(ticketEvents).values({
          ticketId,
          type: "internal_note",
          fromStatus: returnedTicketStatus,
          toStatus: returnedTicketStatus,
          actorType: "admin",
          actorAdminId: params.adminId,
          actorName: params.adminName,
          note: params.note.trim(),
          isPublic: false,
        });
      }
      return { ok: true, ticketCode: loanRow.ticket_code, newLoanStatus: "returned" };
    }

    // cancel
    if (loanRow.status !== "borrowed" && loanRow.status !== "pending_approval") {
      return {
        ok: false,
        status: 409,
        message: "Peminjaman yang sudah selesai atau dibatalkan tidak bisa dibatalkan lagi.",
      };
    }
    const [updatedLoan] = await tx
      .update(loans)
      .set({ status: "cancelled", updatedAt: sql`now()` })
      .where(and(eq(loans.id, loanId), inArray(loans.status, ["borrowed", "pending_approval"])))
      .returning({ id: loans.id });

    if (!updatedLoan) {
      return {
        ok: false,
        status: 409,
        message: "Status peminjaman baru saja diperbarui oleh transaksi lain.",
      };
    }

    const cancelledTicketStatus = getTicketStatusForLoanStatus("cancelled");
    await tx
      .update(tickets)
      .set({
        status: cancelledTicketStatus,
        assignedTo: params.adminId,
        assignedName: params.adminName,
        completedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(eq(tickets.id, ticketId));
    await tx.insert(ticketEvents).values({
      ticketId,
      type: "status_changed",
      fromStatus: loanRow.ticket_status,
      toStatus: cancelledTicketStatus,
      actorType: "admin",
      actorAdminId: params.adminId,
      actorName: params.adminName,
      note: formatLoanCancelledEventNote(params.adminName),
      isPublic: true,
    });
    if (params.note?.trim()) {
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "internal_note",
        fromStatus: cancelledTicketStatus,
        toStatus: cancelledTicketStatus,
        actorType: "admin",
        actorAdminId: params.adminId,
        actorName: params.adminName,
        note: params.note.trim(),
        isPublic: false,
      });
    }
    return { ok: true, ticketCode: loanRow.ticket_code, newLoanStatus: "cancelled" };
  });
}

async function fetchItemsMapForLoans(loanIds: number[]): Promise<Map<number, LoanItemSummary[]>> {
  const map = new Map<number, LoanItemSummary[]>();
  if (loanIds.length === 0) return map;

  const rows = await getDb()
    .select({
      loanId: loanItems.loanId,
      itemId: loanItems.itemId,
      itemName: inventoryItems.name,
      qty: loanItems.qty,
    })
    .from(loanItems)
    .innerJoin(inventoryItems, eq(loanItems.itemId, inventoryItems.id))
    .where(inArray(loanItems.loanId, loanIds))
    .orderBy(asc(inventoryItems.name));

  for (const row of rows) {
    const list = map.get(row.loanId) ?? [];
    list.push({ itemId: row.itemId, itemName: row.itemName, qty: row.qty });
    map.set(row.loanId, list);
  }
  return map;
}

/**
 * Privacy-safe public transaction history (ZERO PII & ZERO purpose/token: no borrower name,
 * no phone, no purpose, no public_token, no private proof URL — F-15).
 */
export async function listPublicLoans(options?: {
  status?: string;
  query?: string;
  limit?: number;
}): Promise<PublicLoanView[]> {
  const db = getDb();
  const todayWib = getTodayWibDateString();
  const limit = Math.min(Math.max(options?.limit ?? 40, 1), 100);

  const rows = await db
    .select({
      id: loans.id,
      ticketCode: tickets.code,
      department: loans.department,
      borrowDate: loans.borrowDate,
      dueDate: loans.dueDate,
      returnedAt: loans.returnedAt,
      status: loans.status,
      createdAt: loans.createdAt,
    })
    .from(loans)
    .innerJoin(tickets, eq(loans.ticketId, tickets.id))
    .orderBy(desc(loans.createdAt))
    .limit(limit);

  const itemsMap = await fetchItemsMapForLoans(rows.map((r) => r.id));
  const normalizedQuery = options?.query?.trim().toLowerCase() ?? "";

  return rows
    .map((row): PublicLoanView => ({
      id: row.id,
      ticketCode: row.ticketCode,
      department: row.department,
      borrowDate: row.borrowDate,
      dueDate: row.dueDate,
      returnedAt: row.returnedAt ? row.returnedAt.toISOString() : null,
      status: row.status,
      effectiveStatus: computeEffectiveLoanStatus(row.status, row.dueDate, todayWib),
      items: itemsMap.get(row.id) ?? [],
      createdAt: row.createdAt.toISOString(),
    }))
    .filter((loan) => {
      if (options?.status && options.status !== "all" && loan.effectiveStatus !== options.status) {
        return false;
      }
      if (normalizedQuery) {
        const haystack = [
          loan.ticketCode,
          loan.department ?? "",
          ...loan.items.map((i) => i.itemName),
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedQuery);
      }
      return true;
    });
}

export const ADMIN_LOANS_CSV_EXPORT_MAX_ROWS = 5_000;

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&");
}

export interface AdminLoanQueryResult {
  items: AdminLoanView[];
  totalCount: number;
  limit: number;
  offset: number;
  truncated: boolean;
}

/**
 * SQL-filtered loan query exclusively for authenticated Admin Panel (`/admin/inventaris` & CSV export).
 * Applies status (including effective `overdue` vs on-time `borrowed`) and search query in SQL BEFORE
 * `LIMIT`/`OFFSET` so older matching loans are never dropped silently (F-20).
 */
export async function queryAdminLoans(options?: {
  status?: string;
  query?: string;
  limit?: number;
  offset?: number;
  maxLimit?: number;
}): Promise<AdminLoanQueryResult> {
  const db = getDb();
  const todayWib = getTodayWibDateString();
  const maxAllowed = Math.min(
    Math.max(options?.maxLimit ?? 500, 1),
    ADMIN_LOANS_CSV_EXPORT_MAX_ROWS,
  );
  const limit = Math.min(Math.max(options?.limit ?? 60, 1), maxAllowed);
  const offset = Math.max(options?.offset ?? 0, 0);

  const conditions = [];
  const rawStatus = options?.status?.trim();
  if (rawStatus && rawStatus !== "all") {
    if (rawStatus === "overdue") {
      conditions.push(and(eq(loans.status, "borrowed"), lt(loans.dueDate, todayWib)));
    } else if (rawStatus === "borrowed") {
      conditions.push(and(eq(loans.status, "borrowed"), gte(loans.dueDate, todayWib)));
    } else if (
      rawStatus === "pending_approval" ||
      rawStatus === "returned" ||
      rawStatus === "cancelled"
    ) {
      conditions.push(eq(loans.status, rawStatus));
    }
  }

  const trimmedQuery = options?.query?.trim() ?? "";
  if (trimmedQuery) {
    const pattern = `%${escapeLikePattern(trimmedQuery)}%`;
    conditions.push(
      sql`(
        ${tickets.code} ilike ${pattern} escape '\\'
        or ${loans.purpose} ilike ${pattern} escape '\\'
        or coalesce(${loans.department}, '') ilike ${pattern} escape '\\'
        or coalesce(${loans.borrowerName}, '') ilike ${pattern} escape '\\'
        or exists (
          select 1
          from public.loan_items li
          inner join public.inventory_items ii on ii.id = li.item_id
          where li.loan_id = ${loans.id}
            and ii.name ilike ${pattern} escape '\\'
        )
      )`,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countResult, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(loans)
      .innerJoin(tickets, eq(loans.ticketId, tickets.id))
      .where(whereClause),
    db
      .select({
        id: loans.id,
        ticketId: loans.ticketId,
        ticketCode: tickets.code,
        borrowerName: loans.borrowerName,
        borrowerContact: loans.borrowerContact,
        department: loans.department,
        purpose: loans.purpose,
        borrowDate: loans.borrowDate,
        dueDate: loans.dueDate,
        returnedAt: loans.returnedAt,
        returnPhotoPath: loans.returnPhotoPath,
        returnPhotoDeletedAt: loans.returnPhotoDeletedAt,
        note: loans.note,
        returnConditionNote: loans.returnConditionNote,
        contactAnonymizedAt: tickets.contactAnonymizedAt,
        status: loans.status,
        createdAt: loans.createdAt,
      })
      .from(loans)
      .innerJoin(tickets, eq(loans.ticketId, tickets.id))
      .where(whereClause)
      .orderBy(desc(loans.createdAt), desc(loans.id))
      .limit(limit)
      .offset(offset),
  ]);

  const totalCount = Number(countResult[0]?.total ?? 0);
  const itemsMap = await fetchItemsMapForLoans(rows.map((r) => r.id));

  const items = rows.map((row): AdminLoanView => ({
    id: row.id,
    ticketId: row.ticketId,
    ticketCode: row.ticketCode,
    borrowerName: row.borrowerName,
    borrowerContact: row.borrowerContact,
    department: row.department,
    purpose: row.purpose,
    borrowDate: row.borrowDate,
    dueDate: row.dueDate,
    returnedAt: row.returnedAt ? row.returnedAt.toISOString() : null,
    note: row.note,
    returnConditionNote: row.returnConditionNote,
    contactAnonymizedAt: row.contactAnonymizedAt ? row.contactAnonymizedAt.toISOString() : null,
    hasReturnPhoto: Boolean(row.returnPhotoPath && !row.returnPhotoDeletedAt),
    returnPhotoDeleted: Boolean(row.returnPhotoDeletedAt),
    status: row.status,
    effectiveStatus: computeEffectiveLoanStatus(row.status, row.dueDate, todayWib),
    items: itemsMap.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
  }));

  return {
    items,
    totalCount,
    limit,
    offset,
    truncated: offset + items.length < totalCount,
  };
}

/**
 * Full loan list exclusively for authenticated Admin Panel (`/admin/inventaris`).
 */
export async function listAdminLoans(options?: {
  status?: string;
  query?: string;
  limit?: number;
  offset?: number;
}): Promise<AdminLoanView[]> {
  const result = await queryAdminLoans(options);
  return result.items;
}

export interface DesyncedInventoryRow {
  ticketId: number;
  code: string;
  ticketStatus: TicketStatus;
  loanId: number | null;
  loanStatus: LoanStatus | null;
}

/**
 * Strictly read-only diagnostic query detecting any `INV-*` tickets whose status is out of sync
 * with their linked `loans` row (or missing a `loans` row altogether) per DEC-021.
 */
export async function findDesyncedInventoryTickets(): Promise<DesyncedInventoryRow[]> {
  const db = getDb();
  const rows = (await db.execute(sql`
    select
      t.id as ticket_id,
      t.code,
      t.status as ticket_status,
      l.id as loan_id,
      l.status as loan_status
    from public.tickets t
    left join public.loans l on l.ticket_id = t.id
    where t.service = 'inventaris'
      and (
        l.id is null
        or not (
          (t.status = 'baru' and l.status = 'pending_approval')
          or (t.status = 'diproses' and l.status = 'borrowed')
          or (t.status = 'selesai' and l.status = 'returned')
          or (t.status = 'dibatalkan' and l.status = 'cancelled')
        )
      )
    order by t.id asc
  `)) as unknown as Array<{
    ticket_id: number | string;
    code: string;
    ticket_status: TicketStatus;
    loan_id: number | string | null;
    loan_status: LoanStatus | null;
  }>;

  return rows.map((r) => ({
    ticketId: Number(r.ticket_id),
    code: r.code,
    ticketStatus: r.ticket_status,
    loanId: r.loan_id !== null ? Number(r.loan_id) : null,
    loanStatus: r.loan_status,
  }));
}

export async function getLoanProofPathById(loanId: number): Promise<string | null> {
  const db = getDb();
  const [row] = await db
    .select({
      returnPhotoPath: loans.returnPhotoPath,
      returnPhotoDeletedAt: loans.returnPhotoDeletedAt,
    })
    .from(loans)
    .where(eq(loans.id, loanId))
    .limit(1);

  if (!row?.returnPhotoPath || row.returnPhotoDeletedAt) return null;
  return row.returnPhotoPath;
}

/**
 * Daily cron job: finds overdue active loans (`status = 'borrowed' AND due_date < todayWib`)
 * not yet reminded today, enqueues + dispatches a consolidated Telegram reminder to the
 * `inventaris` topic, and stamps `last_overdue_reminded_at`.
 */
export async function sendOverdueInventoryReminders(origin: string): Promise<{
  overdueCount: number;
  enqueued: boolean;
  sent: number;
  skippedReason?: string;
}> {
  const db = getDb();
  const todayWib = getTodayWibDateString();
  const startOfTodayWibIso = `${todayWib}T00:00:00+07:00`;

  const overdueRows = await db
    .select({
      id: loans.id,
      ticketCode: tickets.code,
      ticketPublicToken: tickets.publicToken,
      department: loans.department,
      purpose: loans.purpose,
      borrowerName: loans.borrowerName,
      borrowerContact: loans.borrowerContact,
      dueDate: loans.dueDate,
    })
    .from(loans)
    .innerJoin(tickets, eq(loans.ticketId, tickets.id))
    .where(
      and(
        eq(loans.status, "borrowed"),
        lt(loans.dueDate, todayWib),
        sql`(${loans.lastOverdueRemindedAt} is null or ${loans.lastOverdueRemindedAt} < ${startOfTodayWibIso}::timestamptz)`,
      ),
    )
    .orderBy(asc(loans.dueDate));

  if (overdueRows.length === 0) {
    return { overdueCount: 0, enqueued: false, sent: 0, skippedReason: "no_overdue_loans" };
  }

  const routing = await getTelegramRouting();
  const target = routing.inventaris;
  if (!target?.enabled || !target.chatId.trim()) {
    return {
      overdueCount: overdueRows.length,
      enqueued: false,
      sent: 0,
      skippedReason: "telegram_inventaris_disabled",
    };
  }

  const itemsMap = await fetchItemsMapForLoans(overdueRows.map((r) => r.id));
  const cleanOrigin = origin.replace(/\/$/, "");

  const reminderInputs = overdueRows.map((r) => ({
    code: r.ticketCode,
    department: r.department,
    purpose: r.purpose,
    borrowerName: r.borrowerName,
    borrowerContact: r.borrowerContact,
    dueDate: r.dueDate,
    items: itemsMap.get(r.id) ?? [],
    trackingUrl: `${cleanOrigin}${buildPublicTrackingPath(r.ticketCode, r.ticketPublicToken)}`,
  }));

  const batches = formatOverdueReminderTelegramBatches({
    todayWib,
    loans: reminderInputs,
    batchSize: OVERDUE_REMINDER_BATCH_SIZE,
  });

  let totalEnqueued = 0;
  let totalSent = 0;
  const remindedLoanIds: number[] = [];

  for (let b = 0; b < batches.length; b++) {
    const html = batches[b]!;
    const batchLoanIds = overdueRows
      .slice(b * OVERDUE_REMINDER_BATCH_SIZE, (b + 1) * OVERDUE_REMINDER_BATCH_SIZE)
      .map((r) => r.id);

    const [inserted] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: null,
        notificationType: "overdue_reminder",
        chatId: target.chatId.trim(),
        threadId: target.threadId,
        payloadHtml: html,
        replyMarkup: null,
        status: "pending",
      })
      .returning({ id: telegramNotifications.id });

    if (!inserted) continue;
    totalEnqueued += 1;

    const delivery = await processTelegramRetryQueue({ onlyId: inserted.id });
    if (delivery.sent > 0) {
      totalSent += delivery.sent;
      remindedLoanIds.push(...batchLoanIds);
    }
  }

  if (remindedLoanIds.length > 0) {
    await db
      .update(loans)
      .set({ lastOverdueRemindedAt: sql`now()`, updatedAt: sql`now()` })
      .where(inArray(loans.id, remindedLoanIds));
  }

  return {
    overdueCount: overdueRows.length,
    enqueued: totalEnqueued > 0,
    sent: totalSent,
  };
}
