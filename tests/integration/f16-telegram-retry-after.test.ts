import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { telegramNotifications, tickets } from "@/db/schema";
import {
  enqueueNewTicketTelegramNotification,
  processTelegramRetryQueue,
  saveTelegramRouting,
} from "@/modules/telegram/queue";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

describe("F-16 (Telegram 429) — Honor parameters.retry_after instead of fixed backoff", () => {
  let adminId: number;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    adminId = seeded.admin.id;
    await saveTelegramRouting(
      {
        surat: { chatId: "-100429429429", threadId: 7, enabled: true },
        desain: { chatId: "", threadId: null, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "", threadId: null, enabled: false },
      },
      adminId,
    );
  });

  it("schedules nextRetryAt using Telegram's 429 parameters.retry_after (e.g. 120s), not 60s fixed backoff", async () => {
    const db = getDb();
    const [ticket] = await db
      .insert(tickets)
      .values({
        code: "SRT-4291",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "baru",
        title: "Uji Telegram 429 Retry After",
        department: "MEDFO",
        payload: {},
      })
      .returning();

    const enqueued = await enqueueNewTicketTelegramNotification({
      ticket: ticket!,
      origin: "https://portal-ebio.test",
    });
    expect(enqueued.enqueued).toBe(true);
    if (!enqueued.enqueued) return;

    testFetchMocks.telegram.setRateLimit(120);
    const beforeMs = Date.now();
    const result = await processTelegramRetryQueue({ onlyId: enqueued.notificationId });
    expect(result.failed).toBe(1);

    const [row] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.id, enqueued.notificationId));

    expect(row?.status).toBe("pending");
    const delaySeconds = (row!.nextRetryAt.getTime() - beforeMs) / 1000;
    // Must honor retry_after=120s (not 60s fixed attempt-1 backoff)
    expect(delaySeconds).toBeGreaterThanOrEqual(115);
    expect(delaySeconds).toBeLessThanOrEqual(140);
  });
});
