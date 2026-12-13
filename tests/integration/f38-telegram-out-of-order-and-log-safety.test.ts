import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postTelegramWebhook } from "@/app/api/telegram/webhook/route";
import { getDb } from "@/db";
import { telegramNotifications, tickets } from "@/db/schema";
import * as telegramQueue from "@/modules/telegram/queue";
import { saveTelegramRouting } from "@/modules/telegram/queue";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const SECRET = "test_telegram_webhook_secret_32_chars";
const CHAT_ID = -1003800001;
const MESSAGE_ID = 3801;
const CP_USER_1 = 777381;
const CP_USER_2 = 777382;

describe("F-38 — Out-of-Order editMessageText Guard & Sanitized Webhook Error Logging", () => {
  let ticketId: number;
  let ticketToken: string;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    const db = getDb();

    await saveTelegramRouting(
      {
        surat: { chatId: String(CHAT_ID), threadId: 3, enabled: true },
        desain: { chatId: "", threadId: null, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "", threadId: null, enabled: false },
      },
      seeded.admin.id,
    );

    testFetchMocks.telegram.setMemberStatus(CHAT_ID, CP_USER_1, "member");
    testFetchMocks.telegram.setMemberStatus(CHAT_ID, CP_USER_2, "member");

    ticketToken = generatePublicTrackingToken();
    const [ticket] = await db
      .insert(tickets)
      .values({
        code: "SRT-3801",
        publicToken: ticketToken,
        service: "surat",
        status: "baru",
        title: "Uji Out-of-Order Edit",
        department: "MEDFO",
        payload: {},
      })
      .returning();
    ticketId = ticket!.id;

    await db.insert(telegramNotifications).values({
      ticketId,
      notificationType: "new_ticket",
      chatId: String(CHAT_ID),
      threadId: 3,
      messageId: MESSAGE_ID,
      payloadHtml: "<b>[SRT-3801] Baru</b>",
      status: "sent",
      attempts: 1,
      sentAt: new Date(),
    });
  });

  it("never reverts telegram_notifications or final Telegram message back to 'Sedang Diproses' when claim & complete race out-of-order", async () => {
    // Make the FIRST editMessageText slow (simulating delayed network for `claim`)
    // while the SECOND editMessageText (`complete`) finishes fast.
    let editCallIndex = 0;

    const origFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const urlStr =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes("/editMessageText")) {
        const myIdx = ++editCallIndex;
        if (myIdx === 1) {
          // Delay the first (claim -> diproses) edit so complete -> selesai finishes first
          await new Promise((r) => setTimeout(r, 180));
        }
      }
      return origFetch(input, init);
    });

    try {
      const claimPromise = invokeRouteHandler(
        postTelegramWebhook,
        createNextRequest("/api/telegram/webhook", {
          method: "POST",
          headers: { "x-telegram-bot-api-secret-token": SECRET },
          body: {
            update_id: 38001,
            callback_query: {
              id: "cb_claim_38",
              from: { id: CP_USER_1, is_bot: false, first_name: "Pengurus A" },
              message: {
                message_id: MESSAGE_ID,
                chat: { id: CHAT_ID, type: "supergroup" },
              },
              data: `ticket:claim:${ticketId}`,
            },
          },
        }),
      );

      // Give claim ~35ms to commit `diproses` and start its slow editMessageText, then fire `complete`
      await new Promise((r) => setTimeout(r, 35));

      const completePromise = invokeRouteHandler(
        postTelegramWebhook,
        createNextRequest("/api/telegram/webhook", {
          method: "POST",
          headers: { "x-telegram-bot-api-secret-token": SECRET },
          body: {
            update_id: 38002,
            callback_query: {
              id: "cb_complete_38",
              from: { id: CP_USER_2, is_bot: false, first_name: "Pengurus B" },
              message: {
                message_id: MESSAGE_ID,
                chat: { id: CHAT_ID, type: "supergroup" },
              },
              data: `ticket:complete:${ticketId}`,
            },
          },
        }),
      );

      const [r1, r2] = await Promise.all([claimPromise, completePromise]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
    } finally {
      fetchSpy.mockRestore();
    }

    const db = getDb();
    const [notif] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.ticketId, ticketId));

    // Stored payload_html MUST remain 'Selesai' (never reverted to 'Sedang Diproses')
    expect(notif?.payloadHtml).toContain("Selesai");
    expect(notif?.payloadHtml).not.toContain("Sedang Diproses");

    // Final editMessageText received by Telegram API MUST reflect 'Selesai'
    const edits = testFetchMocks.telegram.calls.filter((c) => c.method === "editMessageText");
    expect(edits.length).toBeGreaterThanOrEqual(1);
    const lastEditText = String(edits[edits.length - 1]?.body.text ?? "");
    expect(lastEditText).toContain("Selesai");
    expect(lastEditText).not.toContain("Sedang Diproses");
  });

  it("scrubs chat_id, payload, bot token, and public_token when webhook catches an unexpected error", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const routingSpy = vi.spyOn(telegramQueue, "getTelegramRouting").mockRejectedValueOnce(
      Object.assign(
        new Error(
          `Failed query: update telegram_notifications set payload_html = '<b>RAHASIA</b>' where chat_id = ${CHAT_ID} token=${process.env.TELEGRAM_BOT_TOKEN} slug=SRT-3801-${ticketToken}`,
        ),
        {
          cause: { code: "08006" },
          params: [String(CHAT_ID), "<b>RAHASIA PII</b>", `SRT-3801-${ticketToken}`],
        },
      ),
    );

    try {
      const res = await invokeRouteHandler(
        postTelegramWebhook,
        createNextRequest("/api/telegram/webhook", {
          method: "POST",
          headers: { "x-telegram-bot-api-secret-token": SECRET },
          body: {
            update_id: 38099,
            callback_query: {
              id: "cb_err_38",
              from: { id: CP_USER_1, is_bot: false, first_name: "Pengurus A" },
              message: {
                message_id: MESSAGE_ID,
                chat: { id: CHAT_ID, type: "supergroup" },
              },
              data: `ticket:claim:${ticketId}`,
            },
          },
        }),
      );
      expect(res.status).toBe(200);
    } finally {
      routingSpy.mockRestore();
      const logged = errorSpy.mock.calls
        .flat()
        .map((v) => String(v))
        .join(" ");
      errorSpy.mockRestore();

      expect(logged).toContain("[POST /api/telegram/webhook]");
      expect(logged).toContain("pgCode=08006");
      expect(logged).not.toContain(String(CHAT_ID));
      expect(logged).not.toContain("RAHASIA");
      expect(logged).not.toContain(ticketToken);
      expect(logged).not.toContain(process.env.TELEGRAM_BOT_TOKEN!);
    }
  });
});
