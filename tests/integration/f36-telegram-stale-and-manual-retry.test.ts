import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postTelegramAction } from "@/app/api/admin/telegram/action/route";
import { getDb } from "@/db";
import { telegramNotifications, tickets } from "@/db/schema";
import {
  processTelegramRetryQueue,
  resetNotificationForManualRetry,
} from "@/modules/telegram/queue";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

describe("F-36 — Stale Recovery Respects max_attempts & Manual Retry Blocks Sent Rows", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("marks stale processing rows with attempts >= max_attempts as failed instead of exceeding max_attempts", async () => {
    const db = getDb();
    const [tExhausted] = await db
      .insert(tickets)
      .values({
        code: "SRT-3601",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "baru",
        title: "Stale Exhausted",
        payload: {},
      })
      .returning();

    const [tRecoverable] = await db
      .insert(tickets)
      .values({
        code: "SRT-3602",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "baru",
        title: "Stale Recoverable",
        payload: {},
      })
      .returning();

    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const [exhaustedRow] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: tExhausted!.id,
        notificationType: "new_ticket",
        chatId: "-1003600001",
        payloadHtml: "<b>[SRT-3601] Exhausted</b>",
        status: "processing",
        attempts: 5,
        maxAttempts: 5,
        updatedAt: tenMinAgo,
      })
      .returning();

    const [recoverableRow] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: tRecoverable!.id,
        notificationType: "new_ticket",
        chatId: "-1003600001",
        payloadHtml: "<b>[SRT-3602] Recoverable</b>",
        status: "processing",
        attempts: 2,
        maxAttempts: 5,
        updatedAt: tenMinAgo,
      })
      .returning();

    const summary = await processTelegramRetryQueue({ limit: 10 });
    expect(summary.sent).toBe(1);

    const [afterExhausted] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.id, exhaustedRow!.id));
    const [afterRecoverable] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.id, recoverableRow!.id));

    expect(afterExhausted?.status).toBe("failed");
    expect(afterExhausted?.attempts).toBe(5); // Must NEVER become 6/5!

    expect(afterRecoverable?.status).toBe("sent");
    expect(afterRecoverable?.attempts).toBe(3);

    const sendCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
    expect(sendCalls).toHaveLength(1);
    expect(String(sendCalls[0]?.body.text)).toContain("SRT-3602");
  });

  it("refuses manual retry for rows already in status 'sent' (both service helper & admin action route)", async () => {
    const db = getDb();
    const [tSent] = await db
      .insert(tickets)
      .values({
        code: "SRT-3603",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "baru",
        title: "Already Sent",
        payload: {},
      })
      .returning();

    const [sentRow] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: tSent!.id,
        notificationType: "new_ticket",
        chatId: "-1003600001",
        messageId: 777,
        payloadHtml: "<b>[SRT-3603] Already Sent</b>",
        status: "sent",
        attempts: 1,
        maxAttempts: 5,
        sentAt: new Date(),
      })
      .returning();

    const resetOk = await resetNotificationForManualRetry(sentRow!.id);
    expect(resetOk).toBe(false);

    asAdmin();
    const res = await invokeRouteHandler(
      postTelegramAction,
      createNextRequest("/api/admin/telegram/action", {
        method: "POST",
        body: { action: "retry_queue", notificationId: sentRow!.id },
      }),
    );
    expect(res.status).toBe(409);

    const [stillSent] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.id, sentRow!.id));
    expect(stillSent?.status).toBe("sent");
    expect(stillSent?.messageId).toBe(777);
    expect(testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage")).toHaveLength(0);
  });
});
