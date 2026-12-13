import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postInventoryReturns } from "@/app/api/inventory/returns/route";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { links, telegramNotifications, tickets } from "@/db/schema";
import { processTelegramRetryQueue, saveTelegramRouting } from "@/modules/telegram/queue";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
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

  it("enforces global hourly upload quota on /api/inventory/returns across distinct IPs", async () => {
    process.env.GLOBAL_UPLOADS_PER_HOUR_LIMIT = "1";

    const makeReturnForm = () => {
      const fd = new FormData();
      fd.set("ticketCode", "INV-9999");
      fd.set("phoneLast4", "1234");
      fd.set(
        "photo",
        new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "p.jpg", { type: "image/jpeg" }),
      );
      return fd;
    };

    // First attempt passes global upload quota (reaches D2 validation -> 400/404, not 429)
    const r1 = await invokeRouteHandler(
      postInventoryReturns,
      createNextRequest("/api/inventory/returns", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.31" },
        formData: makeReturnForm(),
      }),
    );
    expect(r1.status).not.toBe(429);

    // Second attempt from different IP hits global hourly upload quota -> 429
    const r2 = await invokeRouteHandler(
      postInventoryReturns,
      createNextRequest("/api/inventory/returns", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.32" },
        formData: makeReturnForm(),
      }),
    );
    expect(r2.status).toBe(429);
    const body2 = (await r2.json()) as { ok: boolean; message: string };
    expect(body2.message.toLowerCase()).toContain("coba lagi nanti");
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
});
