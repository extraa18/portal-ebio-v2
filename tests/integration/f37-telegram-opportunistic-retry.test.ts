import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { telegramNotifications, tickets } from "@/db/schema";
import { getTodayWibDateString } from "@/modules/forms/validators";
import {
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
});
