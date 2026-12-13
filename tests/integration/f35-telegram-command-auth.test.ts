import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postTelegramWebhook } from "@/app/api/telegram/webhook/route";
import { getDb } from "@/db";
import { admins, tickets } from "@/db/schema";
import { saveTelegramRouting } from "@/modules/telegram/queue";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const SECRET = "test_telegram_webhook_secret_32_chars";
const OFFICIAL_CP_CHAT_ID = -1003500001;
const DISABLED_CHAT_ID = -1003500002;
const ROGUE_GROUP_CHAT_ID = -1003500099;
const REGISTERED_ADMIN_TG_ID = 555001;
const INACTIVE_ADMIN_TG_ID = 555002;
const STRANGER_TG_ID = 999001;

describe("F-35 — Restrict Telegram /status & /id to Official CP Groups and Registered Admin DMs + Rate Limit", () => {
  let ticketCode: string;
  let ticketToken: string;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    const db = getDb();

    // Link test admin with telegram_user_id and add an inactive admin with telegram_user_id
    await db
      .update(admins)
      .set({ telegramUserId: REGISTERED_ADMIN_TG_ID })
      .where(eq(admins.id, seeded.admin.id));

    await db.insert(admins).values({
      email: "inactive.tg@ebio.test",
      name: "Admin Nonaktif",
      role: "operator",
      telegramUserId: INACTIVE_ADMIN_TG_ID,
      active: false,
    });

    await saveTelegramRouting(
      {
        surat: { chatId: String(OFFICIAL_CP_CHAT_ID), threadId: 5, enabled: true },
        desain: { chatId: String(DISABLED_CHAT_ID), threadId: 6, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "", threadId: null, enabled: false },
      },
      seeded.admin.id,
    );

    ticketCode = "SRT-3501";
    ticketToken = generatePublicTrackingToken();
    await db.insert(tickets).values({
      code: ticketCode,
      publicToken: ticketToken,
      service: "surat",
      status: "baru",
      title: "Agenda Rahasia F35",
      department: "MEDFO",
      payload: {},
    });
  });

  async function sendUpdate(message: Record<string, unknown>, updateId: number) {
    return invokeRouteHandler(
      postTelegramWebhook,
      createNextRequest("/api/telegram/webhook", {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": SECRET },
        body: { update_id: updateId, message },
      }),
    );
  }

  it("sends identical uniform denial to stranger DM, inactive admin DM, disabled group, and rogue group (zero ticket/chatId leak)", async () => {
    const replies: string[] = [];

    const scenarios: Array<Record<string, unknown>> = [
      // Stranger DM with REAL full tracking slug
      {
        message_id: 1,
        from: { id: STRANGER_TG_ID, is_bot: false, first_name: "Orang Asing" },
        chat: { id: STRANGER_TG_ID, type: "private" },
        text: `/status ${ticketCode}-${ticketToken}`,
      },
      // Stranger DM with non-existent slug
      {
        message_id: 2,
        from: { id: STRANGER_TG_ID, is_bot: false, first_name: "Orang Asing" },
        chat: { id: STRANGER_TG_ID, type: "private" },
        text: "/status SRT-9999-abcdefgh",
      },
      // Stranger DM /id
      {
        message_id: 3,
        from: { id: STRANGER_TG_ID, is_bot: false, first_name: "Orang Asing" },
        chat: { id: STRANGER_TG_ID, type: "private" },
        text: "/id",
      },
      // Inactive admin DM
      {
        message_id: 4,
        from: { id: INACTIVE_ADMIN_TG_ID, is_bot: false, first_name: "Mantan Admin" },
        chat: { id: INACTIVE_ADMIN_TG_ID, type: "private" },
        text: `/status ${ticketCode}-${ticketToken}`,
      },
      // Disabled CP group
      {
        message_id: 5,
        from: { id: 888001, is_bot: false, first_name: "Anggota Grup Nonaktif" },
        chat: { id: DISABLED_CHAT_ID, type: "supergroup", title: "Grup Nonaktif" },
        text: "/id",
      },
      // Rogue external group
      {
        message_id: 6,
        from: { id: 888002, is_bot: false, first_name: "Grup Luar" },
        chat: { id: ROGUE_GROUP_CHAT_ID, type: "supergroup", title: "Grup Asing" },
        text: `/status ${ticketCode}-${ticketToken}`,
      },
    ];

    for (let i = 0; i < scenarios.length; i++) {
      testFetchMocks.telegram.calls.length = 0;
      const res = await sendUpdate(scenarios[i]!, 35000 + i);
      expect(res.status).toBe(200);
      const sendCall = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
      expect(sendCall, `scenario ${i} should reply with uniform notice`).toBeDefined();
      const text = String(sendCall!.body.text ?? "");
      expect(text).not.toContain("Agenda Rahasia F35");
      expect(text).not.toContain(ticketToken);
      expect(text).not.toContain(String(DISABLED_CHAT_ID));
      expect(text).not.toContain(String(STRANGER_TG_ID));
      replies.push(text);
    }

    // All unauthorized replies MUST be 100% identical (no existence oracle)
    expect(new Set(replies).size).toBe(1);
  });

  it("allows /status and /id in official enabled CP group (for active member) and in DM for active registered admin", async () => {
    // 1. Official CP group active member -> /status and /id succeed
    testFetchMocks.telegram.setMemberStatus(OFFICIAL_CP_CHAT_ID, 777001, "member");
    testFetchMocks.telegram.calls.length = 0;
    await sendUpdate(
      {
        message_id: 10,
        message_thread_id: 5,
        from: { id: 777001, is_bot: false, first_name: "Staf CP" },
        chat: { id: OFFICIAL_CP_CHAT_ID, type: "supergroup", title: "CP Resmi" },
        text: `/status ${ticketCode}-${ticketToken}`,
      },
      35100,
    );
    const cpStatusCall = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
    expect(String(cpStatusCall?.body.text ?? "")).toContain("Agenda Rahasia F35");

    testFetchMocks.telegram.calls.length = 0;
    await sendUpdate(
      {
        message_id: 11,
        message_thread_id: 5,
        from: { id: 777001, is_bot: false, first_name: "Staf CP" },
        chat: { id: OFFICIAL_CP_CHAT_ID, type: "supergroup", title: "CP Resmi" },
        text: "/id",
      },
      35101,
    );
    const cpIdCall = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
    expect(String(cpIdCall?.body.text ?? "")).toContain(String(OFFICIAL_CP_CHAT_ID));

    // 2. Active admin with registered telegram_user_id via DM -> /status and /id succeed
    testFetchMocks.telegram.calls.length = 0;
    await sendUpdate(
      {
        message_id: 12,
        from: { id: REGISTERED_ADMIN_TG_ID, is_bot: false, first_name: "Admin Utama" },
        chat: { id: REGISTERED_ADMIN_TG_ID, type: "private" },
        text: `/status ${ticketCode}-${ticketToken}`,
      },
      35102,
    );
    const dmStatusCall = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
    expect(String(dmStatusCall?.body.text ?? "")).toContain("Agenda Rahasia F35");

    testFetchMocks.telegram.calls.length = 0;
    await sendUpdate(
      {
        message_id: 13,
        from: { id: REGISTERED_ADMIN_TG_ID, is_bot: false, first_name: "Admin Utama" },
        chat: { id: REGISTERED_ADMIN_TG_ID, type: "private" },
        text: "/id",
      },
      35103,
    );
    const dmIdCall = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
    expect(String(dmIdCall?.body.text ?? "")).toContain(String(REGISTERED_ADMIN_TG_ID));
  });

  it("rate-limits repeated command spam from the same Telegram user/chat to protect bot quota", async () => {
    testFetchMocks.telegram.calls.length = 0;
    for (let i = 0; i < 25; i++) {
      await sendUpdate(
        {
          message_id: 100 + i,
          from: { id: 999777, is_bot: false, first_name: "Spammer" },
          chat: { id: 999777, type: "private" },
          text: "/status SRT-0001-abcdefgh",
        },
        35200 + i,
      );
    }

    const replyCount = testFetchMocks.telegram.calls.filter(
      (c) => c.method === "sendMessage",
    ).length;
    // Must stop replying once per-sender command rate limit is exceeded (strictly < 25)
    expect(replyCount).toBeLessThan(25);
    expect(replyCount).toBeGreaterThan(0);
  });

  it("fails closed on /status and inline button callbacks whenever Telegram getChatMember fails (HTTP 500, network error, malformed response, or left/restricted)", async () => {
    const db = getDb();
    const [ticketRow] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.code, ticketCode))
      .limit(1);
    expect(ticketRow).toBeDefined();

    // Capture baseline uniform denial message from stranger DM
    testFetchMocks.telegram.calls.length = 0;
    await sendUpdate(
      {
        message_id: 200,
        from: { id: STRANGER_TG_ID, is_bot: false, first_name: "Stranger" },
        chat: { id: STRANGER_TG_ID, type: "private" },
        text: `/status ${ticketCode}-${ticketToken}`,
      },
      35300,
    );
    const baselineDenial = String(
      testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage")?.body.text ?? "",
    );
    expect(baselineDenial.length).toBeGreaterThan(10);

    const failureModes: Array<"http500" | "network" | "malformed"> = [
      "http500",
      "network",
      "malformed",
    ];

    for (let i = 0; i < failureModes.length; i++) {
      const mode = failureModes[i]!;
      testFetchMocks.telegram.setMethodFailure("getChatMember", mode);

      // 1. /status command inside official CP group MUST fail closed with identical uniform denial
      testFetchMocks.telegram.calls.length = 0;
      const cmdRes = await sendUpdate(
        {
          message_id: 210 + i,
          message_thread_id: 5,
          from: { id: 777100 + i, is_bot: false, first_name: "CP Member" },
          chat: { id: OFFICIAL_CP_CHAT_ID, type: "supergroup", title: "CP Resmi" },
          text: `/status ${ticketCode}-${ticketToken}`,
        },
        35310 + i,
      );
      expect(cmdRes.status).toBe(200);
      const replyCall = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
      expect(
        replyCall,
        `mode=${mode} must still reply with uniform fail-closed denial`,
      ).toBeDefined();
      expect(String(replyCall?.body.text ?? "")).toBe(baselineDenial);
      expect(String(replyCall?.body.text ?? "")).not.toContain("Agenda Rahasia F35");

      // 2. Callback button `Ambil` inside official CP group MUST fail closed (status remains `baru`)
      testFetchMocks.telegram.calls.length = 0;
      const cbRes = await invokeRouteHandler(
        postTelegramWebhook,
        createNextRequest("/api/telegram/webhook", {
          method: "POST",
          headers: { "x-telegram-bot-api-secret-token": SECRET },
          body: {
            update_id: 35320 + i,
            callback_query: {
              id: `cb-fail-closed-${mode}`,
              from: { id: 777100 + i, is_bot: false, first_name: "CP Member" },
              data: `ticket:claim:${ticketRow!.id}`,
              message: {
                message_id: 999,
                chat: { id: OFFICIAL_CP_CHAT_ID, type: "supergroup", title: "CP Resmi" },
              },
            },
          },
        }),
      );
      expect(cbRes.status).toBe(200);
      const answerCall = testFetchMocks.telegram.calls.find(
        (c) => c.method === "answerCallbackQuery",
      );
      expect(answerCall, `mode=${mode} callback must answer fail-closed alert`).toBeDefined();
      expect(answerCall?.body.show_alert).toBe(true);

      const [reloaded] = await db
        .select()
        .from(tickets)
        .where(eq(tickets.id, ticketRow!.id))
        .limit(1);
      expect(reloaded?.status).toBe("baru");
    }

    // Also verify `restricted` / `left` member status fails closed
    testFetchMocks.telegram.setMethodFailure("getChatMember", null);
    for (const status of ["left", "kicked", "restricted"]) {
      testFetchMocks.telegram.setMemberStatus(OFFICIAL_CP_CHAT_ID, 777555, status);
      testFetchMocks.telegram.calls.length = 0;
      await sendUpdate(
        {
          message_id: 250,
          message_thread_id: 5,
          from: { id: 777555, is_bot: false, first_name: "Ex Member" },
          chat: { id: OFFICIAL_CP_CHAT_ID, type: "supergroup", title: "CP Resmi" },
          text: `/status ${ticketCode}-${ticketToken}`,
        },
        35350,
      );
      const replyCall = testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage");
      expect(String(replyCall?.body.text ?? "")).toBe(baselineDenial);
    }
  });
});
