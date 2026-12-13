import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { POST as telegramWebhookPost } from "@/app/api/telegram/webhook/route";
import { getDb } from "@/db";
import { ticketEvents, tickets } from "@/db/schema";
import { saveTelegramRouting } from "@/modules/telegram/queue";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const WEBHOOK_SECRET = "test_telegram_webhook_secret_32_chars";
const SURAT_CHAT_ID = -1001111111111;
const DESAIN_CHAT_ID = -1002222222222;
const DISABLED_KONSUL_CHAT_ID = -1003333333333;
const CP_USER_ID = 777001;

function buildCallbackUpdate(params: {
  callbackId: string;
  chatId: number;
  action: "claim" | "complete";
  ticketId: number;
  userId?: number;
}) {
  return {
    update_id: Math.floor(Math.random() * 1_000_000),
    callback_query: {
      id: params.callbackId,
      from: {
        id: params.userId ?? CP_USER_ID,
        is_bot: false,
        first_name: "Pengurus",
        last_name: "Uji",
        username: "pengurus_uji",
      },
      message: {
        message_id: 501,
        chat: {
          id: params.chatId,
          type: "supergroup",
          title: "Grup Uji",
        },
      },
      data: `ticket:${params.action}:${params.ticketId}`,
    },
  };
}

async function seedTicket(params: {
  code: string;
  service: "surat" | "desain" | "konsul" | "inventaris";
}) {
  const db = getDb();
  const [row] = await db
    .insert(tickets)
    .values({
      code: params.code,
      publicToken: generatePublicTrackingToken(),
      service: params.service,
      status: "baru",
      title: `Tiket Uji ${params.code}`,
      requesterName: "Pemohon Uji",
      requesterContact: "081200000001",
      payload: { keperluan: "Pengujian F-18" },
    })
    .returning();
  return row!;
}

describe("F-18 — Telegram Webhook Callback Group Authorization (enabled & service ownership)", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();

    // Configure distinct groups: surat (enabled), desain (enabled), konsul (DISABLED), inventaris (disabled/empty)
    await saveTelegramRouting(
      {
        surat: { enabled: true, chatId: String(SURAT_CHAT_ID), threadId: null },
        desain: { enabled: true, chatId: String(DESAIN_CHAT_ID), threadId: null },
        konsul: { enabled: false, chatId: String(DISABLED_KONSUL_CHAT_ID), threadId: null },
        inventaris: { enabled: false, chatId: "", threadId: null },
      },
      1,
    );

    // User is an active member in all 3 configured groups
    testFetchMocks.telegram.setMemberStatus(SURAT_CHAT_ID, CP_USER_ID, "member");
    testFetchMocks.telegram.setMemberStatus(DESAIN_CHAT_ID, CP_USER_ID, "member");
    testFetchMocks.telegram.setMemberStatus(DISABLED_KONSUL_CHAT_ID, CP_USER_ID, "member");
  });

  it("rejects callback from a group configured with enabled=false (ticket stays baru, alert shown)", async () => {
    const konsulTicket = await seedTicket({ code: "KSL-0181", service: "konsul" });

    const req = createNextRequest("http://localhost:3000/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": WEBHOOK_SECRET },
      body: buildCallbackUpdate({
        callbackId: "cb-disabled-group",
        chatId: DISABLED_KONSUL_CHAT_ID,
        action: "claim",
        ticketId: konsulTicket.id,
      }),
    });

    const res = await telegramWebhookPost(req);
    expect(res.status).toBe(200);

    // Ticket must NOT be mutated
    const db = getDb();
    const [after] = await db.select().from(tickets).where(eq(tickets.id, konsulTicket.id)).limit(1);
    expect(after?.status).toBe("baru");
    expect(after?.assignedName).toBeNull();

    const events = await db
      .select()
      .from(ticketEvents)
      .where(eq(ticketEvents.ticketId, konsulTicket.id));
    expect(events).toHaveLength(0);

    // Must NOT edit message, MUST answer callback with show_alert: true
    expect(
      testFetchMocks.telegram.calls.filter((c) => c.method === "editMessageText"),
    ).toHaveLength(0);
    const answers = testFetchMocks.telegram.calls.filter((c) => c.method === "answerCallbackQuery");
    expect(answers).toHaveLength(1);
    expect(answers[0]?.body.show_alert).toBe(true);
  });

  it("rejects callback from an enabled group belonging to a DIFFERENT service (desain group acting on surat ticket)", async () => {
    const suratTicket = await seedTicket({ code: "SRT-0182", service: "surat" });

    for (const action of ["claim", "complete"] as const) {
      testFetchMocks.telegram.reset();
      testFetchMocks.telegram.setMemberStatus(DESAIN_CHAT_ID, CP_USER_ID, "member");

      const req = createNextRequest("http://localhost:3000/api/telegram/webhook", {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": WEBHOOK_SECRET },
        body: buildCallbackUpdate({
          callbackId: `cb-wrong-service-${action}`,
          chatId: DESAIN_CHAT_ID,
          action,
          ticketId: suratTicket.id,
        }),
      });

      const res = await telegramWebhookPost(req);
      expect(res.status).toBe(200);

      const answers = testFetchMocks.telegram.calls.filter(
        (c) => c.method === "answerCallbackQuery",
      );
      expect(answers).toHaveLength(1);
      expect(answers[0]?.body.show_alert).toBe(true);
      expect(
        testFetchMocks.telegram.calls.filter((c) => c.method === "editMessageText"),
      ).toHaveLength(0);
    }

    const db = getDb();
    const [after] = await db.select().from(tickets).where(eq(tickets.id, suratTicket.id)).limit(1);
    expect(after?.status).toBe("baru");
    expect(after?.completedAt).toBeNull();
  });

  it("rejects callback on a shared chatId when that specific ticket's service has enabled=false", async () => {
    // Shared group: desain is enabled on DESAIN_CHAT_ID, surat is disabled on the SAME DESAIN_CHAT_ID
    await saveTelegramRouting(
      {
        surat: { enabled: false, chatId: String(DESAIN_CHAT_ID), threadId: null },
        desain: { enabled: true, chatId: String(DESAIN_CHAT_ID), threadId: null },
        konsul: { enabled: false, chatId: "", threadId: null },
        inventaris: { enabled: false, chatId: "", threadId: null },
      },
      1,
    );
    const suratTicket = await seedTicket({ code: "SRT-0183", service: "surat" });

    const req = createNextRequest("http://localhost:3000/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": WEBHOOK_SECRET },
      body: buildCallbackUpdate({
        callbackId: "cb-shared-chat-service-disabled",
        chatId: DESAIN_CHAT_ID,
        action: "claim",
        ticketId: suratTicket.id,
      }),
    });

    const res = await telegramWebhookPost(req);
    expect(res.status).toBe(200);

    const db = getDb();
    const [after] = await db.select().from(tickets).where(eq(tickets.id, suratTicket.id)).limit(1);
    expect(after?.status).toBe("baru");
    const answers = testFetchMocks.telegram.calls.filter((c) => c.method === "answerCallbackQuery");
    expect(answers).toHaveLength(1);
    expect(answers[0]?.body.show_alert).toBe(true);
  });

  it("allows callback from the matching enabled service group and updates ticket status", async () => {
    const suratTicket = await seedTicket({ code: "SRT-0184", service: "surat" });

    const req = createNextRequest("http://localhost:3000/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": WEBHOOK_SECRET },
      body: buildCallbackUpdate({
        callbackId: "cb-valid-surat",
        chatId: SURAT_CHAT_ID,
        action: "claim",
        ticketId: suratTicket.id,
      }),
    });

    const res = await telegramWebhookPost(req);
    expect(res.status).toBe(200);

    const db = getDb();
    const [after] = await db.select().from(tickets).where(eq(tickets.id, suratTicket.id)).limit(1);
    expect(after?.status).toBe("diproses");
    expect(after?.assignedName).toContain("Pengurus Uji");
    expect(
      testFetchMocks.telegram.calls.filter((c) => c.method === "editMessageText"),
    ).toHaveLength(1);
  });
});
