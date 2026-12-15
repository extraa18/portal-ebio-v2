import fs from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportLoans } from "@/app/api/admin/export/loans/route";
import { GET as exportTickets } from "@/app/api/admin/export/tickets/route";
import {
  GET as getAdminTicketById,
  PATCH as patchAdminTicketById,
} from "@/app/api/admin/tickets/[id]/route";
import { POST as postRotateTicketToken } from "@/app/api/admin/tickets/[id]/rotate-token/route";
import { GET as getInventoryCatalog } from "@/app/api/inventory/catalog/route";
import { GET as getInventoryHistory } from "@/app/api/inventory/history/route";
import { POST as postInventoryLoans } from "@/app/api/inventory/loans/route";
import { POST as postInventoryReturns } from "@/app/api/inventory/returns/route";
import { POST as postTelegramWebhook } from "@/app/api/telegram/webhook/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { getPgErrorCode } from "@/db/errors";
import { inventoryItems, rateLimits, telegramNotifications, ticketEvents } from "@/db/schema";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { processTelegramRetryQueue, saveTelegramRouting } from "@/modules/telegram/queue";
import { getPublicTicketByTrackingCode } from "@/modules/tickets/service";
import { asAdmin, asOperator, clearTestSession } from "../helpers/auth";
import { resetAndSeedTestDb, withPostgresRole } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const VALID_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
  0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
  0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27,
  0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0xff, 0xc4, 0x00, 0x14,
  0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0x00, 0xff, 0xd9,
]);

function addDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

describe("F-15 — Tokenized Tracking Links, Guard Trigger, Rotation & Public Privacy", () => {
  let adminId: number;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    adminId = seeded.admin.id;

    await saveTelegramRouting(
      {
        surat: { chatId: "-100555666777", threadId: 10, enabled: true },
        desain: { chatId: "", threadId: null, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "-100555666777", threadId: 20, enabled: true },
      },
      adminId,
    );
  });

  it("generates an 8-char public_token on ticket creation, embeds it in WA/Telegram (link preview disabled), and rejects short-code lookups", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const todayWib = getTodayWibDateString();
      const eventDate = addDaysIso(todayWib, 14);
      const deadlineDate = addDaysIso(todayWib, 7);

      const submitRes = await invokeRouteHandler<{
        ok: boolean;
        result?: {
          ticket: { id: number; code: string };
          publicTrackingCode: string;
          trackingPath: string;
          trackingUrl: string;
          whatsapp: { fullMessage: string; waUrl: string };
        };
      }>(
        postSurat,
        createNextRequest("/api/tickets/surat", {
          method: "POST",
          ip: "198.51.100.11",
          body: {
            values: {
              departemen: "MEDFO",
              jenisSurat: "Undangan",
              namaKegiatan: "Workshop Audit Keamanan",
              ditujukanUntuk: "Wadir 3",
              tanggalAcara: eventDate,
              tempat: "Gedung Pascasarjana",
              tanpaJamKhusus: true,
              deadlineSurat: deadlineDate,
              namaPj: "Rina Rahasia",
              nrpPj: "2122600001",
              kontakPj: "081234567890",
              namaKetupel: "Dimas Rahasia",
              nrpKetupel: "2122600002",
            },
            _hp: "",
          },
        }),
      );

      expect(submitRes.status).toBe(201);
      const payload = await submitRes.json();
      expect(payload.ok).toBe(true);
      const result = payload.result!;
      expect(result.ticket.code).toBe("SRT-0001");
      expect(result.publicTrackingCode).toMatch(/^SRT-0001-[abcdefghjkmnpqrstuvwxyz23456789]{8}$/);
      const token = result.publicTrackingCode.split("-")[2]!;
      expect(result.trackingPath).toBe(`/lacak/SRT-0001-${token}`);
      expect(result.trackingUrl).toContain(`/lacak/SRT-0001-${token}`);
      expect(result.whatsapp.fullMessage).toContain(`/lacak/SRT-0001-${token}`);
      expect(decodeURIComponent(result.whatsapp.waUrl)).toContain(`/lacak/SRT-0001-${token}`);

      // Telegram outbox & actual Telegram sendMessage call disable link preview & carry tokenized link
      const db = getDb();
      await processTelegramRetryQueue();
      const sendCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
      expect(sendCalls.length).toBeGreaterThanOrEqual(1);
      expect(String(sendCalls[0]?.body.text)).toContain(`/lacak/SRT-0001-${token}`);
      expect(sendCalls[0]?.body.link_preview_options).toEqual({ is_disabled: true });

      const [outboxRow] = await db
        .select()
        .from(telegramNotifications)
        .where(eq(telegramNotifications.ticketId, result.ticket.id));
      expect(outboxRow?.payloadHtml).toContain(`/lacak/SRT-0001-${token}`);

      // Lookup requires FULL tokenized slug — short code or wrong token returns null
      expect(await getPublicTicketByTrackingCode("SRT-0001")).toBeNull();
      expect(await getPublicTicketByTrackingCode("SRT-0001-abcdefgh")).toBeNull();
      const found = await getPublicTicketByTrackingCode(`SRT-0001-${token}`);
      expect(found).not.toBeNull();
      expect(found?.code).toBe("SRT-0001");

      // Telegram /status (inside official CP group per F-35) rejects short code without leaking token,
      // and accepts full tokenized code with link preview disabled
      const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET!;
      testFetchMocks.telegram.setMemberStatus(-100555666777, 777001, "member");
      testFetchMocks.telegram.calls.length = 0;

      const shortStatusRes = await invokeRouteHandler(
        postTelegramWebhook,
        createNextRequest("/api/telegram/webhook", {
          method: "POST",
          headers: { "x-telegram-bot-api-secret-token": webhookSecret },
          body: {
            update_id: 91001,
            message: {
              message_id: 10,
              from: { id: 777001, is_bot: false, first_name: "Pengurus CP" },
              chat: { id: -100555666777, type: "supergroup" },
              text: "/status SRT-0001",
            },
          },
        }),
      );
      expect(shortStatusRes.status).toBe(200);
      const shortReply = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
      expect(String(shortReply?.body.text ?? "")).not.toContain(token);
      expect(shortReply?.body.link_preview_options).toEqual({ is_disabled: true });

      testFetchMocks.telegram.calls.length = 0;
      const fullStatusRes = await invokeRouteHandler(
        postTelegramWebhook,
        createNextRequest("/api/telegram/webhook", {
          method: "POST",
          headers: { "x-telegram-bot-api-secret-token": webhookSecret },
          body: {
            update_id: 91002,
            message: {
              message_id: 11,
              from: { id: 777001, is_bot: false, first_name: "Pengurus CP" },
              chat: { id: -100555666777, type: "supergroup" },
              text: `/status SRT-0001-${token}`,
            },
          },
        }),
      );
      expect(fullStatusRes.status).toBe(200);
      const fullReply = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
      expect(String(fullReply?.body.text ?? "")).toContain(`/lacak/SRT-0001-${token}`);
      expect(fullReply?.body.link_preview_options).toEqual({ is_disabled: true });

      // Token must NEVER appear in console logs or rate_limits keys
      const allLogged = [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls]
        .flat()
        .map((x) => String(x))
        .join(" ");
      expect(allLogged).not.toContain(token);

      const rlRows = await db.select({ key: rateLimits.key }).from(rateLimits);
      for (const row of rlRows) {
        expect(row.key).not.toContain(token);
      }
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("enforces DB public_token format/immutability trigger and super-admin-only rotation with internal audit event", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();

    const submitRes = await invokeRouteHandler<{
      ok: boolean;
      result: { ticket: { id: number; code: string }; publicTrackingCode: string };
    }>(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        ip: "198.51.100.12",
        body: {
          values: {
            departemen: "PSDM",
            jenisSurat: "Undangan",
            namaKegiatan: "Uji Rotasi Token",
            ditujukanUntuk: "Bagian Umum",
            tanggalAcara: addDaysIso(todayWib, 14),
            tempat: "Ruang Rapat",
            tanpaJamKhusus: true,
            deadlineSurat: addDaysIso(todayWib, 7),
            namaPj: "Sari Uji",
            nrpPj: "2122600011",
            kontakPj: "081234560000",
            namaKetupel: "Budi Uji",
            nrpKetupel: "2122600012",
          },
          _hp: "",
        },
      }),
    );
    expect(submitRes.status).toBe(201);
    const { ticket, publicTrackingCode } = (await submitRes.json()).result;
    const oldToken = publicTrackingCode.split("-")[2]!;

    // 1. DB CHECK constraint rejects invalid alphabet / length on direct insert
    let badFormatCode: string | null = null;
    try {
      await db.execute(sql`
        INSERT INTO public.tickets (code, public_token, service, status, title)
        VALUES ('SRT-9991', '0o1li234', 'surat', 'baru', 'Bad Token')
      `);
    } catch (err) {
      badFormatCode = getPgErrorCode(err);
    }
    expect(badFormatCode).toBe("23514");

    // 2. DB BEFORE UPDATE trigger rejects direct SQL mutation of public_token
    let directUpdateCode: string | null = null;
    try {
      await db.execute(sql`
        UPDATE public.tickets SET public_token = 'abcdefgh' WHERE id = ${ticket.id}
      `);
    } catch (err) {
      directUpdateCode = getPgErrorCode(err);
    }
    expect(directUpdateCode).toBe("42501");

    // 3. Normal admin PATCH (status/note) still works without tripping the trigger
    asOperator();
    const normalPatch = await invokeRouteHandler(
      patchAdminTicketById,
      createNextRequest(`/api/admin/tickets/${ticket.id}`, {
        method: "PATCH",
        body: { status: "diproses", note: "Sedang diproses" },
      }),
      { params: { id: String(ticket.id) } },
    );
    expect(normalPatch.status).toBe(200);

    // 4. Rotation endpoint rejects unauthenticated (401) and operator (403)
    clearTestSession();
    const unauthRotate = await invokeRouteHandler(
      postRotateTicketToken,
      createNextRequest(`/api/admin/tickets/${ticket.id}/rotate-token`, { method: "POST" }),
      { params: { id: String(ticket.id) } },
    );
    expect(unauthRotate.status).toBe(401);

    asOperator();
    const opRotate = await invokeRouteHandler(
      postRotateTicketToken,
      createNextRequest(`/api/admin/tickets/${ticket.id}/rotate-token`, { method: "POST" }),
      { params: { id: String(ticket.id) } },
    );
    expect(opRotate.status).toBe(403);

    // 5. Super-admin rotation succeeds, invalidates old token, activates new token, logs internal note WITHOUT token
    asAdmin();
    const adminRotate = await invokeRouteHandler<
      {
        ok: boolean;
        detail: { publicTrackingCode: string; trackingPath: string };
      },
      { id: string }
    >(
      postRotateTicketToken,
      createNextRequest(`/api/admin/tickets/${ticket.id}/rotate-token`, { method: "POST" }),
      { params: { id: String(ticket.id) } },
    );
    expect(adminRotate.status).toBe(200);
    const rotatedBody = await adminRotate.json();
    const newTrackingCode = rotatedBody.detail.publicTrackingCode;
    const newToken = newTrackingCode.split("-")[2]!;
    expect(newToken).not.toBe(oldToken);
    expect(rotatedBody.detail.trackingPath).toBe(`/lacak/${ticket.code}-${newToken}`);

    expect(await getPublicTicketByTrackingCode(`${ticket.code}-${oldToken}`)).toBeNull();
    expect(await getPublicTicketByTrackingCode(`${ticket.code}-${newToken}`)).not.toBeNull();

    const events = await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, ticket.id));
    const rotateEvent = events.find((e) => !e.isPublic && e.note?.toLowerCase().includes("tautan"));
    expect(rotateEvent).toBeDefined();
    expect(rotateEvent?.note).not.toContain(oldToken);
    expect(rotateEvent?.note).not.toContain(newToken);
  });

  it("never leaks public_token in CSV exports or public inventory APIs, and omits purpose/PII from public history", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();

    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Proyektor F15", category: "Elektronik", stockTotal: 2, active: true })
      .returning();

    const secretPurpose = "Rapat Rahasia Internal Panitia X99";
    const loanRes = await invokeRouteHandler<{
      ok: boolean;
      result: {
        loanId: number;
        ticket: { id: number; code: string };
        publicTrackingCode: string;
        trackingPath: string;
      };
    }>(
      postInventoryLoans,
      createNextRequest("/api/inventory/loans", {
        method: "POST",
        ip: "198.51.100.15",
        body: {
          department: "MEDFO",
          purpose: secretPurpose,
          borrowDate: addDaysIso(todayWib, 1),
          dueDate: addDaysIso(todayWib, 2),
          borrowerName: "Rahasia Peminjam",
          borrowerContact: "081234567890",
          items: [{ itemId: item!.id, qty: 1 }],
        },
      }),
    );
    expect(loanRes.status).toBe(201);
    const loanResult = (await loanRes.json()).result;
    const invToken = loanResult.publicTrackingCode.split("-")[2]!;
    expect(loanResult.trackingPath).toBe(`/lacak/${loanResult.ticket.code}-${invToken}`);

    // 1. Admin detail DOES expose trackingPath/publicTrackingCode
    asAdmin();
    const detailRes = await invokeRouteHandler<
      {
        ok: boolean;
        detail: { publicTrackingCode: string; trackingPath: string };
      },
      { id: string }
    >(
      getAdminTicketById,
      createNextRequest(`/api/admin/tickets/${loanResult.ticket.id}`, { method: "GET" }),
      { params: { id: String(loanResult.ticket.id) } },
    );
    expect(detailRes.status).toBe(200);
    expect((await detailRes.json()).detail.trackingPath).toBe(
      `/lacak/${loanResult.ticket.code}-${invToken}`,
    );

    // 2. CSV exports MUST NOT contain token
    const ticketsCsvRes = await invokeRouteHandler(
      exportTickets,
      createNextRequest("/api/admin/export/tickets", { method: "GET" }),
    );
    expect(ticketsCsvRes.status).toBe(200);
    expect(await ticketsCsvRes.text()).not.toContain(invToken);

    const loansCsvRes = await invokeRouteHandler(
      exportLoans,
      createNextRequest("/api/admin/export/loans", { method: "GET" }),
    );
    expect(loansCsvRes.status).toBe(200);
    expect(await loansCsvRes.text()).not.toContain(invToken);

    // 3. Public inventory catalog & history MUST NOT contain token, purpose, borrowerName, or borrowerContact
    clearTestSession();
    const catalogRes = await invokeRouteHandler(
      getInventoryCatalog,
      createNextRequest("/api/inventory/catalog", { method: "GET" }),
    );
    expect(catalogRes.status).toBe(200);
    expect(await catalogRes.text()).not.toContain(invToken);

    const historyRes = await invokeRouteHandler(
      getInventoryHistory,
      createNextRequest("/api/inventory/history", { method: "GET" }),
    );
    expect(historyRes.status).toBe(200);
    const historyText = await historyRes.text();
    expect(historyText).not.toContain(invToken);
    expect(historyText).not.toContain(secretPurpose);
    expect(historyText).not.toContain("Rahasia Peminjam");
    expect(historyText).not.toContain("7890");
    expect(historyText).not.toContain('"purpose"');
    expect(historyText).not.toContain('"publicToken"');

    // Searching by private purpose must NOT act as an oracle on public history
    const oracleRes = await invokeRouteHandler<{ ok: boolean; loans: unknown[] }>(
      getInventoryHistory,
      createNextRequest("/api/inventory/history", {
        method: "GET",
        searchParams: { q: "Rahasia Internal" },
      }),
    );
    expect(oracleRes.status).toBe(200);
    expect((await oracleRes.json()).loans).toHaveLength(0);

    // 4. D2-verified return response returns tokenized trackingPath for the borrower
    const fd = new FormData();
    fd.set("ticketCode", loanResult.ticket.code);
    fd.set("phoneLast4", "7890");
    fd.set("photo", new File([VALID_JPEG_BYTES], "bukti.jpg", { type: "image/jpeg" }));
    const returnRes = await invokeRouteHandler<{
      ok: boolean;
      ticketCode: string;
      trackingPath: string;
    }>(
      postInventoryReturns,
      createNextRequest("/api/inventory/returns", {
        method: "POST",
        ip: "198.51.100.16",
        formData: fd,
      }),
    );
    expect(returnRes.status).toBe(200);
    expect((await returnRes.json()).trackingPath).toBe(
      `/lacak/${loanResult.ticket.code}-${invToken}`,
    );

    // 5. RLS: anon role cannot read tickets.public_token
    let anonErrCode: string | null = null;
    try {
      await withPostgresRole("anon", null, async (tx) => {
        await tx`SELECT public_token FROM public.tickets LIMIT 1`;
      });
    } catch (err) {
      anonErrCode = getPgErrorCode(err);
    }
    expect(anonErrCode).toBe("42501");

    // 6. Migration 0001 SQL is safe if executed twice (idempotent)
    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), "src/db/migrations/0001_add_ticket_public_token.sql"),
      "utf-8",
    );
    for (const stmt of migrationSql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean)) {
      await db.execute(sql.raw(stmt));
    }
  });
});
