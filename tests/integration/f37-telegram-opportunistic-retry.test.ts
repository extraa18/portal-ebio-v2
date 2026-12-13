import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { telegramNotifications, tickets } from "@/db/schema";
import { getTodayWibDateString } from "@/modules/forms/validators";
import {
  OPPORTUNISTIC_DRAIN_LIMIT,
  OPPORTUNISTIC_LEASE_SECONDS,
  OPPORTUNISTIC_TIME_BUDGET_MS,
  processTelegramOpportunisticAfterSubmit,
  saveTelegramRouting,
} from "@/modules/telegram/queue";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, flushAfterCallbacks, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

function addDaysIso(iso: string, delta: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

describe("F-37 — Opportunistic Telegram Retry in after() Without Adding User Latency or Duplicate Sends", () => {
  let adminId: number;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    adminId = seeded.admin.id;
    await saveTelegramRouting(
      {
        surat: { chatId: "-1003700001", threadId: 9, enabled: true },
        desain: { chatId: "", threadId: null, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "", threadId: null, enabled: false },
      },
      adminId,
    );
  });

  it("drains due pending backlog notifications inside after() on new submit without delaying the user HTTP response", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();

    // Seed 2 overdue/due pending rows from an earlier short outage
    const backlogIds: number[] = [];
    for (let i = 1; i <= 2; i++) {
      const [t] = await db
        .insert(tickets)
        .values({
          code: `SRT-370${i}`,
          publicToken: generatePublicTrackingToken(),
          service: "surat",
          status: "baru",
          title: `Backlog Outage ${i}`,
          payload: {},
        })
        .returning();

      const [notif] = await db
        .insert(telegramNotifications)
        .values({
          ticketId: t!.id,
          notificationType: "new_ticket",
          chatId: "-1003700001",
          threadId: 9,
          payloadHtml: `<b>[SRT-370${i}] Backlog Outage ${i}</b>`,
          status: "pending",
          attempts: 1,
          maxAttempts: 5,
          nextRetryAt: new Date(Date.now() - 60_000),
        })
        .returning();
      backlogIds.push(notif!.id);
    }

    // Add 350ms artificial latency to Telegram API to prove user response does NOT wait for Telegram
    testFetchMocks.telegram.setMethodDelay("sendMessage", 350);

    const started = performance.now();
    const submitRes = await invokeRouteHandler(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        ip: "198.51.100.37",
        body: {
          values: {
            departemen: "MEDFO",
            jenisSurat: "Undangan",
            namaKegiatan: "Submit Baru F37",
            ditujukanUntuk: "Wadir 3",
            tanggalAcara: addDaysIso(todayWib, 14),
            tempat: "Ruang Rapat",
            tanpaJamKhusus: true,
            deadlineSurat: addDaysIso(todayWib, 7),
            namaPj: "Rina",
            nrpPj: "2122600001",
            kontakPj: "081234567890",
            namaKetupel: "Dimas",
            nrpKetupel: "2122600002",
          },
          _hp: "",
        },
      }),
    );
    const responseElapsedMs = performance.now() - started;

    expect(submitRes.status).toBe(201);
    // User response must return BEFORE Telegram's 350ms × 3 = 1,050ms delivery work
    expect(responseElapsedMs).toBeLessThan(350);

    // Now drain Next.js `after()` callbacks
    await flushAfterCallbacks();

    // Both backlog rows AND the newly submitted ticket notification must now be `sent`
    const allRows = await db.select().from(telegramNotifications);
    expect(allRows).toHaveLength(3);
    for (const row of allRows) {
      expect(row.status, `notif ${row.id} should be sent`).toBe("sent");
    }
    for (const id of backlogIds) {
      const row = allRows.find((r) => r.id === id);
      expect(row?.status).toBe("sent");
    }
  });

  it("never double-sends due backlog rows when 5 opportunistic after() workers run in parallel", async () => {
    const db = getDb();
    for (let i = 1; i <= 4; i++) {
      const [t] = await db
        .insert(tickets)
        .values({
          code: `SRT-371${i}`,
          publicToken: generatePublicTrackingToken(),
          service: "surat",
          status: "baru",
          title: `Parallel Backlog ${i}`,
          payload: {},
        })
        .returning();

      await db.insert(telegramNotifications).values({
        ticketId: t!.id,
        notificationType: "new_ticket",
        chatId: "-1003700001",
        threadId: 9,
        payloadHtml: `<b>[SRT-371${i}] Parallel Backlog ${i}</b>`,
        status: "pending",
        attempts: 1,
        maxAttempts: 5,
        nextRetryAt: sql`now() - interval '2 minutes'`,
      });
    }

    testFetchMocks.telegram.setMethodDelay("sendMessage", 40);

    await Promise.all(
      Array.from({ length: 5 }, () => processTelegramOpportunisticAfterSubmit(undefined)),
    );

    const sendCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
    expect(sendCalls).toHaveLength(4);

    const sentRows = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.status, "sent"));
    expect(sentRows).toHaveLength(4);
  });

  it("caps each opportunistic pass to 5 rows and keeps lease strictly longer than the 5s time budget", async () => {
    expect(OPPORTUNISTIC_DRAIN_LIMIT).toBe(5);
    expect(OPPORTUNISTIC_TIME_BUDGET_MS).toBeLessThanOrEqual(5_000);
    expect(OPPORTUNISTIC_LEASE_SECONDS * 1000).toBeGreaterThan(OPPORTUNISTIC_TIME_BUDGET_MS);

    const db = getDb();
    for (let i = 1; i <= 8; i++) {
      const [t] = await db
        .insert(tickets)
        .values({
          code: `SRT-372${i}`,
          publicToken: generatePublicTrackingToken(),
          service: "surat",
          status: "baru",
          title: `Cap Row ${i}`,
          payload: {},
        })
        .returning();

      await db.insert(telegramNotifications).values({
        ticketId: t!.id,
        notificationType: "new_ticket",
        chatId: "-1003700001",
        threadId: 9,
        payloadHtml: `<b>[SRT-372${i}] Cap Row ${i}</b>`,
        status: "pending",
        attempts: 1,
        maxAttempts: 5,
        nextRetryAt: sql`now() - interval '2 minutes'`,
      });
    }

    const res = await processTelegramOpportunisticAfterSubmit(undefined);
    expect(res.skippedLease).toBe(false);
    expect(res.backlogProcessed).toBe(5);
    expect(res.backlogSent).toBe(5);
    expect(res.backlogTimedOut).toBe(false);

    const remainingPending = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.status, "pending"));
    expect(remainingPending).toHaveLength(3);
  });

  it("stops early when time budget is exhausted and releases remaining claimed rows back to pending (never stuck in processing)", async () => {
    const db = getDb();
    for (let i = 1; i <= 5; i++) {
      const [t] = await db
        .insert(tickets)
        .values({
          code: `SRT-373${i}`,
          publicToken: generatePublicTrackingToken(),
          service: "surat",
          status: "baru",
          title: `Slow Drain Row ${i}`,
          payload: {},
        })
        .returning();

      await db.insert(telegramNotifications).values({
        ticketId: t!.id,
        notificationType: "new_ticket",
        chatId: "-1003700001",
        threadId: 9,
        payloadHtml: `<b>[SRT-373${i}] Slow Drain Row ${i}</b>`,
        status: "pending",
        attempts: 1,
        maxAttempts: 5,
        nextRetryAt: sql`now() - interval '2 minutes'`,
      });
    }

    // 120ms per Telegram sendMessage with a tight 180ms budget -> should send 1-2 rows and cut off early
    testFetchMocks.telegram.setMethodDelay("sendMessage", 120);

    const res = await processTelegramOpportunisticAfterSubmit(undefined, {
      maxDurationMs: 180,
    });

    expect(res.skippedLease).toBe(false);
    expect(res.backlogTimedOut).toBe(true);
    expect(res.backlogSent).toBeGreaterThanOrEqual(1);
    expect(res.backlogSent).toBeLessThan(5);
    expect(res.backlogReleased).toBe(5 - res.backlogSent);

    // Zero rows left stranded in `processing`; all unsent rows must immediately be `pending`
    const allRows = await db.select().from(telegramNotifications);
    const processingRows = allRows.filter((r) => r.status === "processing");
    const pendingRows = allRows.filter((r) => r.status === "pending");
    const sentRows = allRows.filter((r) => r.status === "sent");

    expect(processingRows).toHaveLength(0);
    expect(sentRows).toHaveLength(res.backlogSent);
    expect(pendingRows).toHaveLength(5 - res.backlogSent);
  });
});
