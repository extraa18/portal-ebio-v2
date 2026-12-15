import { beforeEach, describe, expect, it } from "vitest";
import { GET as getAdminAdmins, POST as postAdminAdmins } from "@/app/api/admin/admins/route";
import { PATCH as patchAdminById } from "@/app/api/admin/admins/[id]/route";
import { POST as postTelegramWebhook } from "@/app/api/telegram/webhook/route";
import { getDb } from "@/db";
import { tickets } from "@/db/schema";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin, asOperator } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const SECRET = "test_telegram_webhook_secret_32_chars";
const NEW_GROUP_CHAT_ID = -50012345;
const UPGRADED_SUPERGROUP_ID = -10099887766;
const GROUP_ADMIN_TG_ID = 610001;
const GROUP_CREATOR_TG_ID = 610002;
const REGULAR_MEMBER_TG_ID = 610003;
const DM_USER_TG_ID = 610099;

describe("NEW-01 — Telegram /id Onboarding (New Group / Supergroup / DM) & Admin Panel ID Telegram", () => {
  let adminId: number;
  let operatorId: number;
  let ticketCode: string;
  let ticketToken: string;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    adminId = seeded.admin.id;
    operatorId = seeded.operator.id;
    const db = getDb();

    ticketCode = "SRT-4101";
    ticketToken = generatePublicTrackingToken();
    await db.insert(tickets).values({
      code: ticketCode,
      publicToken: ticketToken,
      service: "surat",
      status: "baru",
      title: "Agenda Uji NEW01",
      department: "MEDFO",
      payload: {},
    });
  });

  async function sendWebhook(message: Record<string, unknown>, updateId: number) {
    return invokeRouteHandler(
      postTelegramWebhook,
      createNextRequest("/api/telegram/webhook", {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": SECRET },
        body: { update_id: updateId, message },
      }),
    );
  }

  it("allows /id in an unsaved new group and upgraded supergroup ONLY for verified Telegram group admins (fail closed), returning only chat_id and thread_id", async () => {
    // 1. New group (NOT yet saved in telegram_routing): Telegram administrator -> allowed
    testFetchMocks.telegram.setMemberStatus(NEW_GROUP_CHAT_ID, GROUP_ADMIN_TG_ID, "administrator");
    testFetchMocks.telegram.calls.length = 0;

    const resNew = await sendWebhook(
      {
        message_id: 10,
        from: { id: GROUP_ADMIN_TG_ID, is_bot: false, first_name: "Admin Grup" },
        chat: { id: NEW_GROUP_CHAT_ID, type: "group", title: "Grup Rahasia Baru" },
        text: "/id",
      },
      41001,
    );
    expect(resNew.status).toBe(200);
    const newReply = String(
      testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage")?.body.text ?? "",
    );
    expect(newReply).toContain(String(NEW_GROUP_CHAT_ID));
    expect(newReply).not.toContain("Grup Rahasia Baru");

    // 2. Upgraded supergroup with Topics thread_id (NOT yet saved in telegram_routing): creator -> allowed
    testFetchMocks.telegram.setMemberStatus(UPGRADED_SUPERGROUP_ID, GROUP_CREATOR_TG_ID, "creator");
    testFetchMocks.telegram.calls.length = 0;

    const resUpgraded = await sendWebhook(
      {
        message_id: 11,
        message_thread_id: 42,
        from: { id: GROUP_CREATOR_TG_ID, is_bot: false, first_name: "Pemilik Grup" },
        chat: { id: UPGRADED_SUPERGROUP_ID, type: "supergroup", title: "Supergroup CP" },
        text: "/id",
      },
      41002,
    );
    expect(resUpgraded.status).toBe(200);
    const upgReply = String(
      testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage")?.body.text ?? "",
    );
    expect(upgReply).toContain(String(UPGRADED_SUPERGROUP_ID));
    expect(upgReply).toContain("42");
    expect(upgReply).not.toContain("Supergroup CP");

    // 3. Regular non-admin group member -> REJECTED without leaking chat_id/thread_id
    testFetchMocks.telegram.setMemberStatus(UPGRADED_SUPERGROUP_ID, REGULAR_MEMBER_TG_ID, "member");
    testFetchMocks.telegram.calls.length = 0;
    await sendWebhook(
      {
        message_id: 12,
        message_thread_id: 42,
        from: { id: REGULAR_MEMBER_TG_ID, is_bot: false, first_name: "Anggota Biasa" },
        chat: { id: UPGRADED_SUPERGROUP_ID, type: "supergroup", title: "Supergroup CP" },
        text: "/id",
      },
      41003,
    );
    const memberReply = String(
      testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage")?.body.text ?? "",
    );
    expect(memberReply).not.toContain(String(UPGRADED_SUPERGROUP_ID));
    expect(memberReply).not.toContain("42");

    // 4. getChatMember failure -> FAIL CLOSED (no chat_id leak)
    for (const mode of ["http500", "network", "malformed"] as const) {
      testFetchMocks.telegram.setMethodFailure("getChatMember", mode);
      testFetchMocks.telegram.calls.length = 0;
      await sendWebhook(
        {
          message_id: 13,
          message_thread_id: 42,
          from: { id: GROUP_ADMIN_TG_ID, is_bot: false, first_name: "Admin Grup" },
          chat: { id: UPGRADED_SUPERGROUP_ID, type: "supergroup", title: "Supergroup CP" },
          text: "/id",
        },
        41004,
      );
      const failReply = String(
        testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage")?.body.text ?? "",
      );
      expect(failReply, `mode=${mode} must fail closed`).not.toContain(
        String(UPGRADED_SUPERGROUP_ID),
      );
    }
    testFetchMocks.telegram.setMethodFailure("getChatMember", null);
  });

  it("returns ONLY the sender's own Telegram ID for /id in private DM (without leaking admin or ticket data)", async () => {
    testFetchMocks.telegram.calls.length = 0;
    const res = await sendWebhook(
      {
        message_id: 20,
        from: { id: DM_USER_TG_ID, is_bot: false, first_name: "Pengurus Baru" },
        chat: { id: DM_USER_TG_ID, type: "private" },
        text: "/id",
      },
      41020,
    );
    expect(res.status).toBe(200);
    const reply = String(
      testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage")?.body.text ?? "",
    );
    expect(reply).toContain(String(DM_USER_TG_ID));
    expect(reply).not.toContain(ticketCode);
    expect(reply).not.toContain("Chat ID:");
  });

  it("manages admins.telegram_user_id via super-admin-only API (numeric, unique, self-editable) and unlocks DM /status without raw SQL", async () => {
    // 1. Operator CANNOT set telegramUserId (403)
    asOperator();
    const opPatch = await invokeRouteHandler(
      patchAdminById,
      createNextRequest(`/api/admin/admins/${operatorId}`, {
        method: "PATCH",
        body: { telegramUserId: 7771001 },
      }),
      { params: { id: String(operatorId) } },
    );
    expect(opPatch.status).toBe(403);

    // 2. Super-admin can update their OWN telegramUserId via PATCH (and GET reflects it)
    asAdmin();
    const selfPatch = await invokeRouteHandler(
      patchAdminById,
      createNextRequest(`/api/admin/admins/${adminId}`, {
        method: "PATCH",
        body: { telegramUserId: "7771001" },
      }),
      { params: { id: String(adminId) } },
    );
    expect(selfPatch.status).toBe(200);
    const selfBody = (await selfPatch.json()) as {
      ok: boolean;
      admin?: { telegramUserId?: number | null };
    };
    expect(selfBody.admin?.telegramUserId).toBe(7771001);

    const listRes = await invokeRouteHandler(
      getAdminAdmins,
      createNextRequest("/api/admin/admins"),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      admins: Array<{ id: number; telegramUserId?: number | null }>;
    };
    expect(listBody.admins.find((a) => a.id === adminId)?.telegramUserId).toBe(7771001);

    // 3. Invalid non-numeric / negative / zero telegramUserId -> 400
    for (const bad of ["abc123", "-100123", 0, -5, 12.5, "1234567890123456789"]) {
      const badRes = await invokeRouteHandler(
        patchAdminById,
        createNextRequest(`/api/admin/admins/${operatorId}`, {
          method: "PATCH",
          body: { telegramUserId: bad },
        }),
        { params: { id: String(operatorId) } },
      );
      expect(badRes.status, `bad telegramUserId=${String(bad)} must return 400`).toBe(400);
    }

    // 4. Duplicate telegramUserId on another admin -> 409 (both PATCH and POST)
    const dupPatch = await invokeRouteHandler(
      patchAdminById,
      createNextRequest(`/api/admin/admins/${operatorId}`, {
        method: "PATCH",
        body: { telegramUserId: 7771001 },
      }),
      { params: { id: String(operatorId) } },
    );
    expect(dupPatch.status).toBe(409);

    const dupPost = await invokeRouteHandler(
      postAdminAdmins,
      createNextRequest("/api/admin/admins", {
        method: "POST",
        body: {
          email: "dup.tg@ebio.test",
          name: "Dup TG",
          role: "operator",
          telegramUserId: 7771001,
        },
      }),
    );
    expect(dupPost.status).toBe(409);

    // 5. POST with unique numeric telegramUserId -> 201
    const okPost = await invokeRouteHandler(
      postAdminAdmins,
      createNextRequest("/api/admin/admins", {
        method: "POST",
        body: {
          email: "new.tg@ebio.test",
          name: "New TG Admin",
          role: "operator",
          telegramUserId: "7771002",
        },
      }),
    );
    expect(okPost.status).toBe(201);
    const okPostBody = (await okPost.json()) as { admin?: { telegramUserId?: number | null } };
    expect(okPostBody.admin?.telegramUserId).toBe(7771002);

    // 6. End-to-end: Admin linked via API can now run DM /status without raw SQL!
    testFetchMocks.telegram.calls.length = 0;
    await sendWebhook(
      {
        message_id: 30,
        from: { id: 7771001, is_bot: false, first_name: "Admin Linked" },
        chat: { id: 7771001, type: "private" },
        text: `/status ${ticketCode}-${ticketToken}`,
      },
      41030,
    );
    const statusReply = String(
      testFetchMocks.telegram.calls.find((c) => c.method === "sendMessage")?.body.text ?? "",
    );
    expect(statusReply).toContain("Agenda Uji NEW01");

    // 7. Clearing telegramUserId with null / "" works cleanly
    const clearPatch = await invokeRouteHandler(
      patchAdminById,
      createNextRequest(`/api/admin/admins/${adminId}`, {
        method: "PATCH",
        body: { telegramUserId: null },
      }),
      { params: { id: String(adminId) } },
    );
    expect(clearPatch.status).toBe(200);
    const clearBody = (await clearPatch.json()) as { admin?: { telegramUserId?: number | null } };
    expect(clearBody.admin?.telegramUserId).toBeNull();
  });
});
