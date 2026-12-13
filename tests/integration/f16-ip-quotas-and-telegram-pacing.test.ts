import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postInventoryReturns } from "@/app/api/inventory/returns/route";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import {
  inventoryItems,
  links,
  loanItems,
  loans,
  rateLimits,
  telegramNotifications,
  tickets,
} from "@/db/schema";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { setSettingValue } from "@/lib/settings";
import { processTelegramRetryQueue, saveTelegramRouting } from "@/modules/telegram/queue";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, flushAfterCallbacks, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

function getFutureDateIso(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function makeSuratBody(index: number) {
  return {
    values: {
      departemen: "MEDFO",
      jenisSurat: "Undangan",
      namaKegiatan: `Kegiatan F-16 #${index}`,
      ditujukanUntuk: "Wakil Direktur Kemahasiswaan PENS",
      tanggalAcara: getFutureDateIso(10),
      tempat: "Ruang Rapat PENS",
      tanpaJamKhusus: false,
      jamMulai: "09:00",
      jamSelesai: "11:00",
      deadlineSurat: getFutureDateIso(6),
      namaPj: `PJ ${index}`,
      nrpPj: `21236000${String(index).padStart(2, "0")}`,
      kontakPj: `0812345600${String(index).padStart(2, "0")}`,
      namaKetupel: `Ketupel ${index}`,
      nrpKetupel: `21236100${String(index).padStart(2, "0")}`,
    },
  };
}

describe("F-16: non-spoofable IP extraction, global hourly quotas, and Telegram group pacing", () => {
  const savedEnv = {
    tickets: process.env.GLOBAL_TICKETS_PER_HOUR_LIMIT,
    uploads: process.env.GLOBAL_UPLOADS_PER_HOUR_LIMIT,
    shortener: process.env.GLOBAL_SHORTENER_PER_HOUR_LIMIT,
    tgPace: process.env.TELEGRAM_GROUP_PACE_PER_MINUTE,
  };

  let adminId: number;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    adminId = seeded.admin.id;
  });

  afterEach(() => {
    const restore = (key: string, val: string | undefined) => {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    };
    restore("GLOBAL_TICKETS_PER_HOUR_LIMIT", savedEnv.tickets);
    restore("GLOBAL_UPLOADS_PER_HOUR_LIMIT", savedEnv.uploads);
    restore("GLOBAL_SHORTENER_PER_HOUR_LIMIT", savedEnv.shortener);
    restore("TELEGRAM_GROUP_PACE_PER_MINUTE", savedEnv.tgPace);
  });

  it("enforces global hourly ticket quota across distinct IPs with a friendly 429 message", async () => {
    process.env.GLOBAL_TICKETS_PER_HOUR_LIMIT = "2";

    const r1 = await invokeRouteHandler(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.1", "x-forwarded-for": "203.0.113.1" },
        body: makeSuratBody(1),
      }),
    );
    const r2 = await invokeRouteHandler(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.2", "x-forwarded-for": "203.0.113.2" },
        body: makeSuratBody(2),
      }),
    );
    const r3 = await invokeRouteHandler(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.3", "x-forwarded-for": "203.0.113.3" },
        body: makeSuratBody(3),
      }),
    );

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r3.status).toBe(429);
    const body3 = (await r3.json()) as { ok: boolean; message: string };
    expect(body3.ok).toBe(false);
    expect(body3.message.toLowerCase()).toContain("coba lagi nanti");

    const db = getDb();
    const [ticketRow] = await db.select({ total: count() }).from(tickets);
    expect(ticketRow?.total).toBe(2);
  });

  it("enforces global hourly shortener creation quota across distinct IPs", async () => {
    process.env.GLOBAL_SHORTENER_PER_HOUR_LIMIT = "2";

    const r1 = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.21" },
        body: { targetUrl: "https://example.org/a1", customSlug: "quota-a1" },
      }),
    );
    const r2 = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.22" },
        body: { targetUrl: "https://example.org/a2", customSlug: "quota-a2" },
      }),
    );
    const r3 = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.23" },
        body: { targetUrl: "https://example.org/a3", customSlug: "quota-a3" },
      }),
    );

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r3.status).toBe(429);
    const body3 = (await r3.json()) as { ok: boolean; message: string };
    expect(body3.message.toLowerCase()).toContain("coba lagi nanti");

    const db = getDb();
    const [linkRow] = await db.select({ total: count() }).from(links);
    expect(linkRow?.total).toBe(2);
  });

  it("enforces global hourly upload quota on /api/inventory/returns across distinct IPs without leaking Storage uploads", async () => {
    process.env.GLOBAL_UPLOADS_PER_HOUR_LIMIT = "1";

    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Proyektor F16", category: "Elektronik", stockTotal: 3, active: true })
      .returning();

    const seedLoan = async (code: string) => {
      const [t] = await db
        .insert(tickets)
        .values({
          code,
          publicToken: generatePublicTrackingToken(),
          service: "inventaris",
          status: "diproses",
          title: `Pinjam ${code}`,
          requesterName: "Peminjam F16",
          requesterContact: "6281234561234",
          payload: {},
        })
        .returning();
      const [l] = await db
        .insert(loans)
        .values({
          ticketId: t!.id,
          borrowerName: "Peminjam F16",
          borrowerContact: "6281234561234",
          purpose: `Acara ${code}`,
          borrowDate: "2026-12-10",
          dueDate: "2026-12-15",
          status: "borrowed",
        })
        .returning();
      await db.insert(loanItems).values({ loanId: l!.id, itemId: item!.id, qty: 1 });
    };

    await seedLoan("INV-8001");
    await seedLoan("INV-8002");

    // 1x1 valid minimal PNG bytes so F-04 magic-byte + sharp re-encode passes
    const validPngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
      "base64",
    );

    const makeReturnForm = (ticketCode: string) => {
      const fd = new FormData();
      fd.set("ticketCode", ticketCode);
      fd.set("phoneLast4", "1234");
      fd.set("photo", new File([validPngBytes], "proof.png", { type: "image/png" }));
      return fd;
    };

    // Unauthenticated bogus code does NOT burn global upload quota
    const bogus = await invokeRouteHandler(
      postInventoryReturns,
      createNextRequest("/api/inventory/returns", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.30" },
        formData: makeReturnForm("INV-9999"),
      }),
    );
    expect(bogus.status).toBe(400);

    // First ownership-verified upload succeeds (200)
    const r1 = await invokeRouteHandler(
      postInventoryReturns,
      createNextRequest("/api/inventory/returns", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.31" },
        formData: makeReturnForm("INV-8001"),
      }),
    );
    expect(r1.status).toBe(200);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(1);

    // Second ownership-verified upload from different IP hits global hourly upload quota -> 429 & 0 extra Storage uploads
    const r2 = await invokeRouteHandler(
      postInventoryReturns,
      createNextRequest("/api/inventory/returns", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.32" },
        formData: makeReturnForm("INV-8002"),
      }),
    );
    expect(r2.status).toBe(429);
    const body2 = (await r2.json()) as { ok: boolean; message: string };
    expect(body2.message.toLowerCase()).toContain("coba lagi nanti");
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(1);
  });

  it("paces Telegram queue delivery strictly below per-group rate limit and defers excess without burning attempts", async () => {
    process.env.TELEGRAM_GROUP_PACE_PER_MINUTE = "3";

    await saveTelegramRouting(
      {
        surat: { chatId: "-100777666555", threadId: 1, enabled: true },
        desain: { chatId: "", threadId: null, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "", threadId: null, enabled: false },
      },
      adminId,
    );

    const db = getDb();
    for (let i = 1; i <= 5; i++) {
      await db.insert(telegramNotifications).values({
        ticketId: null,
        notificationType: "overdue_reminder",
        chatId: "-100777666555",
        threadId: 1,
        payloadHtml: `<b>Pesan pacing #${i}</b>`,
        status: "pending",
      });
    }

    const result = await processTelegramRetryQueue({ limit: 10 });
    expect(result.sent).toBe(3);

    const sendCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
    expect(sendCalls).toHaveLength(3);

    // Remaining 2 notifications must be deferred back to pending with attempts=0 (NOT burned as failures)
    const remaining = await db
      .select({ status: telegramNotifications.status, attempts: telegramNotifications.attempts })
      .from(telegramNotifications)
      .where(eq(telegramNotifications.status, "pending"));
    expect(remaining).toHaveLength(2);
    expect(remaining.every((row) => row.attempts === 0)).toBe(true);
  });

  it("evaluates per-IP limit BEFORE global quota so a single-IP flood cannot burn the global counter", async () => {
    process.env.GLOBAL_TICKETS_PER_HOUR_LIMIT = "120";
    const db = getDb();

    // Send 13 requests from the SAME IP (per-IP limit is 10 / 10 min)
    const sameIpStatuses: number[] = [];
    for (let i = 1; i <= 13; i++) {
      const res = await invokeRouteHandler(
        postSurat,
        createNextRequest("/api/tickets/surat", {
          method: "POST",
          headers: { "x-vercel-forwarded-for": "198.51.100.200" },
          body: makeSuratBody(i),
        }),
      );
      sameIpStatuses.push(res.status);
    }

    expect(sameIpStatuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(sameIpStatuses.slice(10).every((s) => s === 429)).toBe(true);

    // Global counter MUST be exactly 10 (NOT 13) because requests 11..13 were blocked per-IP first
    const [globalRow] = await db
      .select({ count: rateLimits.count })
      .from(rateLimits)
      .where(eq(rateLimits.key, "global:tickets:hour:all"))
      .limit(1);
    expect(globalRow?.count).toBe(10);
  });

  it("sends exactly ONE Telegram warning to admin when global hourly quota reaches 70%", async () => {
    process.env.GLOBAL_SHORTENER_PER_HOUR_LIMIT = "10";

    await setSettingValue({
      key: "telegram_routing",
      value: {
        surat: { chatId: "-100900800111", threadId: 1, enabled: false },
        desain: { chatId: "-100900800700", threadId: 9, enabled: true },
        konsul: { chatId: "-100900800800", threadId: 10, enabled: true },
        inventaris: { chatId: "-100900800900", threadId: 11, enabled: true },
      },
      updatedByAdminId: adminId,
    });

    // Requests 1..6 (60%) -> NO alert yet
    for (let i = 1; i <= 6; i++) {
      const res = await invokeRouteHandler(
        postShortenerCreate,
        createNextRequest("/api/shortener/create", {
          method: "POST",
          headers: { "x-vercel-forwarded-for": `198.51.101.${i}` },
          body: { targetUrl: `https://example.org/p${i}`, customSlug: `warn-s${i}` },
        }),
        { flushAfter: true },
      );
      expect(res.status).toBe(201);
    }
    expect(testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage")).toHaveLength(0);

    // Request 7 (70%) -> sends Telegram warning to admin support chat
    const r7 = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.101.7" },
        body: { targetUrl: "https://example.org/p7", customSlug: "warn-s7" },
      }),
      { flushAfter: true },
    );
    expect(r7.status).toBe(201);
    await flushAfterCallbacks();

    const alertCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
    expect(alertCalls).toHaveLength(1);
    expect(String(alertCalls[0]?.body.chat_id)).toBe("-100900800700");
    expect(Number(alertCalls[0]?.body.message_thread_id)).toBe(9);
    expect(String(alertCalls[0]?.body.text)).toContain("70%");

    // Requests 8 & 9 (80%, 90%) -> deduplicated, NO duplicate Telegram warning in the same hour
    for (let i = 8; i <= 9; i++) {
      const res = await invokeRouteHandler(
        postShortenerCreate,
        createNextRequest("/api/shortener/create", {
          method: "POST",
          headers: { "x-vercel-forwarded-for": `198.51.101.${i}` },
          body: { targetUrl: `https://example.org/p${i}`, customSlug: `warn-s${i}` },
        }),
        { flushAfter: true },
      );
      expect(res.status).toBe(201);
    }
    expect(testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage")).toHaveLength(1);
  });
});
