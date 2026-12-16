import { and, eq, inArray, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { inventoryItems, loans, ticketEvents, tickets } from "@/db/schema";
import { setSettingValue } from "@/lib/settings";
import { DEFAULT_RETENTION_POLICY, runDataRetentionCleanup } from "@/modules/admin/retention";
import { rotateTicketPublicToken, updateAdminTicket } from "@/modules/admin/service";
import { getServiceFormConfig } from "@/modules/forms/registry";
import {
  adminUpdateLoanStatus,
  completeInventoryReturn,
  createInventoryLoan,
} from "@/modules/inventory/service";
import { DEFAULT_INVENTORY_POLICY } from "@/modules/inventory/types";
import {
  ADMIN_STATUS_CHANGED_EVENT_NOTE_PREFIX,
  ANONYMIZED_INTERNAL_NOTE,
  ANONYMIZED_INVENTORY_STATUS_NOTE,
  LOAN_APPROVED_EVENT_NOTE_PREFIX,
  LOAN_CANCELLED_EVENT_NOTE_PREFIX,
  LOAN_RETURN_CONFIRMED_EVENT_NOTE_PREFIX,
  REQUESTER_RETURN_EVENT_NOTE,
  TOKEN_ROTATION_EVENT_NOTE_PREFIX,
} from "@/modules/tickets/event-notes";
import { createServiceTicket } from "@/modules/tickets/service";
import { resetAndSeedTestDb } from "../helpers/db";

function futureDateIso(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

describe("Shared ticket_events system note constants — end-to-end writer <-> retention sync", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("preserves every real writer system sentence across +181d retention while anonymizing free-text & legacy non-standard notes", async () => {
    const { admin } = await resetAndSeedTestDb();
    const db = getDb();

    // Disable dry-run-only and require approval so we exercise `approve` as well as `mark_returned`, `cancel`, and requester return
    await setSettingValue({
      key: "retention_policy",
      value: { ...DEFAULT_RETENTION_POLICY, dryRunOnly: false },
      updatedByAdminId: admin.id,
    });
    await setSettingValue({
      key: "inventory_policy",
      value: { ...DEFAULT_INVENTORY_POLICY, requireApproval: true },
      updatedByAdminId: admin.id,
    });

    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: "Proyektor Sync Test",
        category: "Elektronik",
        stockTotal: 5,
        condition: "baik",
        active: true,
      })
      .returning();

    // 1. Service ticket: exercises `updateAdminTicket` (status_changed + free-text internal_note) & `rotateTicketPublicToken`
    const surat = await createServiceTicket({
      config: getServiceFormConfig("surat")!,
      validatedData: {
        departemen: "MEDFO",
        jenisSurat: "Undangan",
        namaKegiatan: "Sinkronisasi Event Notes",
        ditujukanUntuk: "Wadir PENS",
        tanggalAcara: futureDateIso(10),
        tempat: "Aula",
        tanpaJamKhusus: true,
        deadlineSurat: futureDateIso(6),
        namaPj: "Budi Sinkron",
        nrpPj: "2123600501",
        kontakPj: "081234560501",
        namaKetupel: "Sari Sinkron",
        nrpKetupel: "2123600502",
      },
      origin: "https://portal.ebio.test",
    });

    const statusUpdate = await updateAdminTicket({
      ticketId: surat.ticket.id,
      status: "selesai",
      note: "Catatan bebas internal Budi 081234560501",
      isPublicNote: false,
      admin,
    });
    expect(statusUpdate.ok).toBe(true);

    const rotateOutcome = await rotateTicketPublicToken({
      ticketId: surat.ticket.id,
      admin,
    });
    expect(rotateOutcome.ok).toBe(true);

    // 2. Loan A: exercises `approve` + `completeInventoryReturn` (requester return)
    const loanA = await createInventoryLoan({
      department: "MEDFO",
      purpose: "Uji Approve dan Return Peminta",
      borrowDate: futureDateIso(1),
      dueDate: futureDateIso(2),
      borrowerName: "Dina Peminjam",
      borrowerContact: "081234560503",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(loanA.ok).toBe(true);
    if (!loanA.ok) return;

    const approveA = await adminUpdateLoanStatus({
      loanId: loanA.result.loanId,
      action: "approve",
      adminId: admin.id,
      adminName: admin.name,
    });
    expect(approveA.ok).toBe(true);

    const reqReturnA = await completeInventoryReturn({
      loanId: loanA.result.loanId,
      ticketCode: loanA.result.ticket.code,
      phoneLast4: "0503",
      returnPhotoPath: "proofs/sync-test-a.jpg",
      returnConditionNote: "Kondisi mulus dari Dina 081234560503",
    });
    expect(reqReturnA.ok).toBe(true);

    // 3. Loan B: exercises `approve` + `mark_returned` + synthetic legacy non-standard admin status_changed
    const loanB = await createInventoryLoan({
      department: "PSDM",
      purpose: "Uji Mark Returned Admin",
      borrowDate: futureDateIso(1),
      dueDate: futureDateIso(2),
      borrowerName: "Eko Peminjam",
      borrowerContact: "081234560504",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(loanB.ok).toBe(true);
    if (!loanB.ok) return;

    const approveB = await adminUpdateLoanStatus({
      loanId: loanB.result.loanId,
      action: "approve",
      adminId: admin.id,
      adminName: admin.name,
    });
    expect(approveB.ok).toBe(true);

    const markB = await adminUpdateLoanStatus({
      loanId: loanB.result.loanId,
      action: "mark_returned",
      adminId: admin.id,
      adminName: admin.name,
      note: "Catatan bebas pengembalian Eko 081234560504",
    });
    expect(markB.ok).toBe(true);

    // Insert a legacy non-standard admin `status_changed` note on this inventaris ticket
    await db.insert(ticketEvents).values({
      ticketId: loanB.result.ticket.id,
      type: "status_changed",
      fromStatus: "diproses",
      toStatus: "selesai",
      actorType: "admin",
      actorAdminId: admin.id,
      actorName: admin.name,
      note: "Catatan legacy bebas Eko 081234560504",
      isPublic: true,
    });

    // 4. Loan C: exercises `cancel`
    const loanC = await createInventoryLoan({
      department: "KWU",
      purpose: "Uji Cancel Pinjaman",
      borrowDate: futureDateIso(1),
      dueDate: futureDateIso(2),
      borrowerName: "Fajar Peminjam",
      borrowerContact: "081234560505",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(loanC.ok).toBe(true);
    if (!loanC.ok) return;

    const cancelC = await adminUpdateLoanStatus({
      loanId: loanC.result.loanId,
      action: "cancel",
      adminId: admin.id,
      adminName: admin.name,
    });
    expect(cancelC.ok).toBe(true);

    const allTicketIds = [
      surat.ticket.id,
      loanA.result.ticket.id,
      loanB.result.ticket.id,
      loanC.result.ticket.id,
    ];

    // Snapshot all system event notes written BEFORE retention runs
    const eventsBefore = await db
      .select()
      .from(ticketEvents)
      .where(inArray(ticketEvents.ticketId, allTicketIds));

    const findNote = (ticketId: number, predicate: (e: (typeof eventsBefore)[number]) => boolean) =>
      eventsBefore.find((e) => e.ticketId === ticketId && predicate(e));

    const adminStatusEv = findNote(
      surat.ticket.id,
      (e) => e.type === "status_changed" && e.actorType === "admin",
    );
    const tokenRotateEv = findNote(
      surat.ticket.id,
      (e) => e.type === "internal_note" && e.note !== "Catatan bebas internal Budi 081234560501",
    );
    const approveEv = findNote(
      loanA.result.ticket.id,
      (e) => e.type === "status_changed" && e.actorType === "admin" && e.toStatus === "diproses",
    );
    const requesterReturnEv = findNote(
      loanA.result.ticket.id,
      (e) => e.type === "status_changed" && e.actorType === "requester",
    );
    const markReturnedEv = findNote(
      loanB.result.ticket.id,
      (e) =>
        e.type === "status_changed" &&
        e.actorType === "admin" &&
        e.toStatus === "selesai" &&
        e.note !== "Catatan legacy bebas Eko 081234560504",
    );
    const cancelEv = findNote(
      loanC.result.ticket.id,
      (e) => e.type === "status_changed" && e.actorType === "admin" && e.toStatus === "dibatalkan",
    );

    // Every real writer MUST emit text matching the shared constant prefixes/exact strings
    expect(adminStatusEv?.note?.startsWith(ADMIN_STATUS_CHANGED_EVENT_NOTE_PREFIX)).toBe(true);
    expect(tokenRotateEv?.note?.startsWith(TOKEN_ROTATION_EVENT_NOTE_PREFIX)).toBe(true);
    expect(approveEv?.note?.startsWith(LOAN_APPROVED_EVENT_NOTE_PREFIX)).toBe(true);
    expect(requesterReturnEv?.note).toBe(REQUESTER_RETURN_EVENT_NOTE);
    expect(markReturnedEv?.note?.startsWith(LOAN_RETURN_CONFIRMED_EVENT_NOTE_PREFIX)).toBe(true);
    expect(cancelEv?.note?.startsWith(LOAN_CANCELLED_EVENT_NOTE_PREFIX)).toBe(true);

    // Backdate all 4 terminal tickets to +181 days and execute retention anonymization
    await db
      .update(tickets)
      .set({
        completedAt: sql`now() - interval '181 days'`,
        createdAt: sql`now() - interval '185 days'`,
      })
      .where(inArray(tickets.id, allTicketIds));
    await db
      .update(loans)
      .set({ returnedAt: sql`now() - interval '181 days'` })
      .where(inArray(loans.ticketId, allTicketIds));

    const summary = await runDataRetentionCleanup({ dryRun: false, source: "internal" });
    expect(summary.anonymizedTickets).toBe(4);

    // Reload every single event AFTER +181d retention
    const eventsAfter = await db
      .select()
      .from(ticketEvents)
      .where(inArray(ticketEvents.ticketId, allTicketIds));
    const afterById = new Map(eventsAfter.map((e) => [e.id, e]));

    // ALL 6 standard system sentences written by real writers MUST stay preserved verbatim
    expect(afterById.get(adminStatusEv!.id)?.note).toBe(adminStatusEv!.note);
    expect(afterById.get(tokenRotateEv!.id)?.note).toBe(tokenRotateEv!.note);
    expect(afterById.get(approveEv!.id)?.note).toBe(approveEv!.note);
    expect(afterById.get(requesterReturnEv!.id)?.note).toBe(REQUESTER_RETURN_EVENT_NOTE);
    expect(afterById.get(markReturnedEv!.id)?.note).toBe(markReturnedEv!.note);
    expect(afterById.get(cancelEv!.id)?.note).toBe(cancelEv!.note);

    // Meanwhile, free-text internal_note and legacy non-standard inventaris status_changed MUST be anonymized
    const [anonSuratNote] = await db
      .select()
      .from(ticketEvents)
      .where(
        and(
          eq(ticketEvents.ticketId, surat.ticket.id),
          eq(ticketEvents.type, "internal_note"),
          sql`${ticketEvents.id} <> ${tokenRotateEv!.id}`,
        ),
      );
    expect(anonSuratNote?.note).toBe(ANONYMIZED_INTERNAL_NOTE);

    const legacyAfter = eventsAfter.find(
      (e) =>
        e.ticketId === loanB.result.ticket.id &&
        e.type === "status_changed" &&
        e.toStatus === "selesai" &&
        e.id !== markReturnedEv!.id,
    );
    expect(legacyAfter?.note).toBe(ANONYMIZED_INVENTORY_STATUS_NOTE);
  });
});
