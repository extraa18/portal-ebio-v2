import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { PATCH as adminTicketPatch } from "@/app/api/admin/tickets/[id]/route";
import { POST as telegramWebhookPost } from "@/app/api/telegram/webhook/route";
import { getDb } from "@/db";
import { inventoryItems, loans, telegramNotifications, tickets } from "@/db/schema";
import { setSettingValue } from "@/lib/settings";
import { DEFAULT_RETENTION_POLICY, runDataRetentionCleanup } from "@/modules/admin/retention";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import {
  adminUpdateLoanStatus,
  completeInventoryReturn,
  createInventoryLoan,
  findDesyncedInventoryTickets,
  saveInventoryPolicy,
} from "@/modules/inventory/service";
import { PROOFS_BUCKET } from "@/modules/inventory/storage";
import { saveTelegramRouting } from "@/modules/telegram/queue";
import { isSyncedInventoryStatusPair } from "@/modules/tickets/status";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const WEBHOOK_SECRET = "test_telegram_webhook_secret_32_chars";
const INV_CHAT_ID = -1004444444444;
const CP_USER_ID = 888001;

describe("F-09 — INV <-> loans Sync (Option a), Status Transition Matrix, Telegram Links & Reopened Retention Guard", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
    await setSettingValue({
      key: "retention_policy",
      value: { ...DEFAULT_RETENTION_POLICY, dryRunOnly: false },
    });

    await saveTelegramRouting(
      {
        surat: { enabled: false, chatId: "", threadId: null },
        desain: { enabled: false, chatId: "", threadId: null },
        konsul: { enabled: false, chatId: "", threadId: null },
        inventaris: { enabled: true, chatId: String(INV_CHAT_ID), threadId: null },
      },
      1,
    );
    testFetchMocks.telegram.setMemberStatus(INV_CHAT_ID, CP_USER_ID, "member");
  });

  it("blocks changing status of INV-* tickets via PATCH /api/admin/tickets/[id] while still allowing notes/retainPermanently", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();
    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: "Kabel Roll F09",
        category: "Elektronik",
        stockTotal: 2,
        condition: "baik",
        active: true,
      })
      .returning();

    const created = await createInventoryLoan({
      department: "MEDFO",
      purpose: "Uji Sinkronisasi F09",
      borrowDate: todayWib,
      dueDate: todayWib,
      borrowerName: "Peminjam F09",
      borrowerContact: "081234567890",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    asAdmin();

    // Attempting to change status of INV-* ticket directly via /api/admin/tickets/[id] MUST fail with 400
    const badStatusRes = await adminTicketPatch(
      createNextRequest(`http://localhost:3000/api/admin/tickets/${created.result.ticket.id}`, {
        method: "PATCH",
        body: { status: "selesai" },
      }),
      { params: Promise.resolve({ id: String(created.result.ticket.id) }) },
    );
    expect(badStatusRes.status).toBe(400);
    const badBody = (await badStatusRes.json()) as { ok: boolean; message: string };
    expect(badBody.ok).toBe(false);
    expect(badBody.message).toMatch(/inventaris/i);

    // Both ticket and loan MUST stay synced at diproses/borrowed
    const [ticketAfter] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, created.result.ticket.id))
      .limit(1);
    const [loanAfter] = await db
      .select()
      .from(loans)
      .where(eq(loans.id, created.result.loanId))
      .limit(1);
    expect(ticketAfter?.status).toBe("diproses");
    expect(loanAfter?.status).toBe("borrowed");

    // Non-status updates (note & retainPermanently) MUST still succeed with 200
    const noteRes = await adminTicketPatch(
      createNextRequest(`http://localhost:3000/api/admin/tickets/${created.result.ticket.id}`, {
        method: "PATCH",
        body: { note: "Catatan internal inventaris", isPublicNote: false, retainPermanently: true },
      }),
      { params: Promise.resolve({ id: String(created.result.ticket.id) }) },
    );
    expect(noteRes.status).toBe(200);
  });

  it("enforces valid ticket status transition matrix and preserves completed_at when reopened to diproses", async () => {
    const db = getDb();
    const [srt] = await db
      .insert(tickets)
      .values({
        code: "SRT-0901",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "baru",
        title: "Surat Uji Matriks Transisi",
        requesterName: "Pemohon SRT",
        requesterContact: "6281234560901",
        payload: { perihal: "Uji transisi" },
      })
      .returning();

    asAdmin();

    // 1. baru -> diproses (valid)
    const r1 = await adminTicketPatch(
      createNextRequest(`http://localhost:3000/api/admin/tickets/${srt!.id}`, {
        method: "PATCH",
        body: { status: "diproses" },
      }),
      { params: Promise.resolve({ id: String(srt!.id) }) },
    );
    expect(r1.status).toBe(200);

    // 2. diproses -> baru (INVALID -> 400)
    const rInvalidBack = await adminTicketPatch(
      createNextRequest(`http://localhost:3000/api/admin/tickets/${srt!.id}`, {
        method: "PATCH",
        body: { status: "baru" },
      }),
      { params: Promise.resolve({ id: String(srt!.id) }) },
    );
    expect(rInvalidBack.status).toBe(400);

    // 3. diproses -> selesai (valid, populates completed_at)
    const rDone = await adminTicketPatch(
      createNextRequest(`http://localhost:3000/api/admin/tickets/${srt!.id}`, {
        method: "PATCH",
        body: { status: "selesai" },
      }),
      { params: Promise.resolve({ id: String(srt!.id) }) },
    );
    expect(rDone.status).toBe(200);
    const [afterDone] = await db.select().from(tickets).where(eq(tickets.id, srt!.id)).limit(1);
    expect(afterDone?.completedAt).not.toBeNull();
    const savedCompletedAt = afterDone!.completedAt!.toISOString();

    // 4. selesai -> baru (INVALID -> 400), selesai -> ditolak (INVALID -> 400), selesai -> dibatalkan (INVALID -> 400)
    for (const illegalTarget of ["baru", "ditolak", "dibatalkan"] as const) {
      const bad = await adminTicketPatch(
        createNextRequest(`http://localhost:3000/api/admin/tickets/${srt!.id}`, {
          method: "PATCH",
          body: { status: illegalTarget },
        }),
        { params: Promise.resolve({ id: String(srt!.id) }) },
      );
      expect(bad.status, `selesai -> ${illegalTarget} must be rejected with 400`).toBe(400);
    }

    // 5. Re-open selesai -> diproses (VALID, MUST preserve completed_at and NOT set it to null!)
    const rReopen = await adminTicketPatch(
      createNextRequest(`http://localhost:3000/api/admin/tickets/${srt!.id}`, {
        method: "PATCH",
        body: { status: "diproses", note: "Dibuka kembali untuk revisi lampiran" },
      }),
      { params: Promise.resolve({ id: String(srt!.id) }) },
    );
    expect(rReopen.status).toBe(200);
    const [afterReopen] = await db.select().from(tickets).where(eq(tickets.id, srt!.id)).limit(1);
    expect(afterReopen?.status).toBe("diproses");
    expect(afterReopen?.completedAt).not.toBeNull();
    expect(afterReopen!.completedAt!.toISOString()).toBe(savedCompletedAt);

    // 6. dibatalkan is pure terminal (cannot transition to anything else)
    const rCancel = await adminTicketPatch(
      createNextRequest(`http://localhost:3000/api/admin/tickets/${srt!.id}`, {
        method: "PATCH",
        body: { status: "dibatalkan" },
      }),
      { params: Promise.resolve({ id: String(srt!.id) }) },
    );
    expect(rCancel.status).toBe(200);

    for (const target of ["baru", "diproses", "selesai", "ditolak"] as const) {
      const bad = await adminTicketPatch(
        createNextRequest(`http://localhost:3000/api/admin/tickets/${srt!.id}`, {
          method: "PATCH",
          body: { status: target },
        }),
        { params: Promise.resolve({ id: String(srt!.id) }) },
      );
      expect(bad.status, `dibatalkan -> ${target} must be rejected with 400`).toBe(400);
    }
  });

  it("hides Telegram claim/complete buttons for INV-*, includes direct approval link when requireApproval=true, and answers old callbacks directing to Admin > Inventaris", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();
    await saveInventoryPolicy({ requireApproval: true, maxLoanDays: 14, reminderHourWib: 8 }, 1);

    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: "Kamera Persetujuan F09",
        category: "Dokumentasi",
        stockTotal: 2,
        condition: "baik",
        active: true,
      })
      .returning();

    const created = await createInventoryLoan({
      department: "MEDFO",
      purpose: "Liputan Wisuda",
      borrowDate: todayWib,
      dueDate: todayWib,
      borrowerName: "Pemohon Approval",
      borrowerContact: "081234560902",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // 1. Check enqueued Telegram notification for requireApproval=true INV ticket
    const [notif] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.ticketId, created.result.ticket.id))
      .limit(1);

    expect(notif).toBeTruthy();
    const markupJson = JSON.stringify(notif?.replyMarkup ?? {});
    expect(markupJson).not.toContain("ticket:claim:");
    expect(markupJson).not.toContain("ticket:complete:");
    expect(markupJson).toContain("/admin/inventaris?tab=loans&status=pending_approval");
    expect(notif?.payloadHtml).toContain("/admin/inventaris?tab=loans&amp;status=pending_approval");

    // 2. Old Telegram callbacks (`claim` and `complete`) for INV-* MUST NOT mutate and MUST reply directing to Admin > Inventaris
    for (const action of ["claim", "complete"] as const) {
      testFetchMocks.telegram.reset();
      testFetchMocks.telegram.setMemberStatus(INV_CHAT_ID, CP_USER_ID, "member");

      const webhookRes = await telegramWebhookPost(
        createNextRequest("http://localhost:3000/api/telegram/webhook", {
          method: "POST",
          headers: { "x-telegram-bot-api-secret-token": WEBHOOK_SECRET },
          body: {
            update_id: action === "claim" ? 9001 : 9002,
            callback_query: {
              id: `cb-old-inv-${action}`,
              from: { id: CP_USER_ID, is_bot: false, first_name: "CP", last_name: "Inv" },
              message: {
                message_id: 777,
                chat: { id: INV_CHAT_ID, type: "supergroup", title: "Grup INV" },
              },
              data: `ticket:${action}:${created.result.ticket.id}`,
            },
          },
        }),
      );
      expect(webhookRes.status).toBe(200);

      // Ticket & loan must stay synced at baru/pending_approval
      const [tRow] = await db
        .select()
        .from(tickets)
        .where(eq(tickets.id, created.result.ticket.id))
        .limit(1);
      const [lRow] = await db
        .select()
        .from(loans)
        .where(eq(loans.id, created.result.loanId))
        .limit(1);
      expect(tRow?.status).toBe("baru");
      expect(lRow?.status).toBe("pending_approval");

      // Must answer callback with clear guidance to Admin > Inventaris (NOT silent!)
      const answers = testFetchMocks.telegram.calls.filter(
        (c) => c.method === "answerCallbackQuery",
      );
      expect(answers).toHaveLength(1);
      expect(answers[0]?.body.show_alert).toBe(true);
      expect(String(answers[0]?.body.text ?? "")).toMatch(/Admin\s*>\s*Inventaris/i);
    }

    // 3. Approving via Admin Inventaris moves BOTH ticket & loan cleanly to diproses / borrowed
    const approved = await adminUpdateLoanStatus({
      loanId: created.result.loanId,
      action: "approve",
      adminId: 1,
      adminName: "PJ Inventaris",
    });
    expect(approved.ok).toBe(true);
    const [tApproved] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, created.result.ticket.id))
      .limit(1);
    const [lApproved] = await db
      .select()
      .from(loans)
      .where(eq(loans.id, created.result.loanId))
      .limit(1);
    expect(tApproved?.status).toBe("diproses");
    expect(lApproved?.status).toBe("borrowed");
  });

  it("ensures retention cron skips reopened tickets (status=diproses with old completed_at) across anonymize, photo delete, and purge steps", async () => {
    const db = getDb();

    // Ticket A: REOPENED ticket (`diproses`), created 800d ago, old `completed_at` 750d ago (preserved on reopen)
    const [reopenedTicket] = await db
      .insert(tickets)
      .values({
        code: "SRT-0991",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "diproses",
        title: "Tiket Dibuka Kembali dengan completed_at Lama",
        requesterName: "Budi Reopened",
        requesterContact: "6281234569991",
        payload: { namaPj: "Budi Reopened", kontakPj: "6281234569991", perihal: "Revisi" },
        retainPermanently: false,
        createdAt: sql`now() - interval '800 days'`,
        completedAt: sql`now() - interval '750 days'`,
      })
      .returning();

    // Also attach a loan row with an old return photo to verify Step 2 (photo cleanup) ALSO requires terminal ticket status
    const reopenedPhotoPath = "proofs/reopened-guard-test.jpg";
    testFetchMocks.storage.putFile(PROOFS_BUCKET, reopenedPhotoPath);
    const [reopenedLoan] = await db
      .insert(loans)
      .values({
        ticketId: reopenedTicket!.id,
        borrowerName: "Budi Reopened",
        borrowerContact: "6281234569991",
        purpose: "Guard foto retensi",
        borrowDate: "2024-01-01",
        dueDate: "2024-01-05",
        status: "returned",
        returnedAt: sql`now() - interval '120 days'`,
        returnPhotoPath: reopenedPhotoPath,
      })
      .returning();

    // Ticket B (control): truly terminal `selesai`, completed 750d ago -> MUST be processed
    const [terminalTicket] = await db
      .insert(tickets)
      .values({
        code: "SRT-0992",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Tiket Terminal Lama",
        requesterName: "Siti Terminal",
        requesterContact: "6281234569992",
        payload: { namaPj: "Siti Terminal", perihal: "Selesai Lama" },
        retainPermanently: false,
        createdAt: sql`now() - interval '800 days'`,
        completedAt: sql`now() - interval '750 days'`,
      })
      .returning();

    await runDataRetentionCleanup();

    // Reopened ticket MUST be completely untouched across all 3 retention steps!
    const [reopenedAfter] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, reopenedTicket!.id))
      .limit(1);
    expect(reopenedAfter, "reopened ticket must NOT be purged").toBeTruthy();
    expect(reopenedAfter?.contactAnonymizedAt, "reopened ticket must NOT be anonymized").toBeNull();
    expect(reopenedAfter?.requesterName).toBe("Budi Reopened");
    expect(reopenedAfter?.requesterContact).toBe("6281234569991");

    const [loanAfter] = await db
      .select()
      .from(loans)
      .where(eq(loans.id, reopenedLoan!.id))
      .limit(1);
    expect(
      loanAfter?.returnPhotoDeletedAt,
      "photo on non-terminal ticket must NOT be deleted",
    ).toBeNull();
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, reopenedPhotoPath)).toBe(true);

    // Control terminal ticket WAS purged
    const [terminalAfter] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, terminalTicket!.id))
      .limit(1);
    expect(terminalAfter).toBeUndefined();
  });

  it("maintains the 4-pair INV <-> loans invariant across full lifecycles and detects desynced rows via read-only audit query", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();
    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: "HT Invariant F09",
        category: "Komunikasi",
        stockTotal: 5,
        condition: "baik",
        active: true,
      })
      .returning();

    // Lifecycle 1 (requireApproval=true): pending_approval/baru -> borrowed/diproses -> returned/selesai
    await saveInventoryPolicy({ requireApproval: true, maxLoanDays: 14, reminderHourWib: 8 }, 1);
    const l1 = await createInventoryLoan({
      department: "PSDM",
      purpose: "Siklus Approval -> Return",
      borrowDate: todayWib,
      dueDate: todayWib,
      borrowerName: "Peminjam Satu",
      borrowerContact: "081234561001",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(l1.ok).toBe(true);
    if (!l1.ok) return;
    expect(isSyncedInventoryStatusPair(l1.result.ticket.status, l1.result.ticket.loanStatus)).toBe(
      true,
    );
    expect([l1.result.ticket.status, l1.result.ticket.loanStatus]).toEqual([
      "baru",
      "pending_approval",
    ]);

    const l1Approved = await adminUpdateLoanStatus({
      loanId: l1.result.loanId,
      action: "approve",
      adminId: 1,
      adminName: "PJ",
    });
    expect(l1Approved.ok).toBe(true);

    const l1Returned = await completeInventoryReturn({
      loanId: l1.result.loanId,
      ticketCode: l1.result.ticket.code,
      phoneLast4: "1001",
      returnPhotoPath: "proofs/l1-sync.jpg",
    });
    expect(l1Returned.ok).toBe(true);

    // Lifecycle 2 (requireApproval=false): borrowed/diproses -> cancelled/dibatalkan
    await saveInventoryPolicy({ requireApproval: false, maxLoanDays: 14, reminderHourWib: 8 }, 1);
    const l2 = await createInventoryLoan({
      department: "HUMAS",
      purpose: "Siklus Direct -> Cancel",
      borrowDate: todayWib,
      dueDate: todayWib,
      borrowerName: "Peminjam Dua",
      borrowerContact: "081234561002",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(l2.ok).toBe(true);
    if (!l2.ok) return;
    expect([l2.result.ticket.status, l2.result.ticket.loanStatus]).toEqual([
      "diproses",
      "borrowed",
    ]);

    const l2Cancelled = await adminUpdateLoanStatus({
      loanId: l2.result.loanId,
      action: "cancel",
      adminId: 1,
      adminName: "PJ",
    });
    expect(l2Cancelled.ok).toBe(true);

    // Read-only audit query must report 0 desynced rows across all valid lifecycles
    expect(await findDesyncedInventoryTickets()).toHaveLength(0);

    // Simulate a legacy desynced row directly in SQL -> read-only query MUST detect it cleanly
    await db.update(tickets).set({ status: "baru" }).where(eq(tickets.id, l2.result.ticket.id));
    const desynced = await findDesyncedInventoryTickets();
    expect(desynced).toHaveLength(1);
    expect(desynced[0]).toMatchObject({
      ticketId: l2.result.ticket.id,
      code: l2.result.ticket.code,
      ticketStatus: "baru",
      loanId: l2.result.loanId,
      loanStatus: "cancelled",
    });
  });
});
