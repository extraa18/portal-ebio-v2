import crypto from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { admins, telegramNotifications, ticketEvents, tickets, type TicketRow } from "@/db/schema";
import { checkRateLimit } from "@/lib/rate-limit";
import { getPublicTicketByTrackingCode } from "@/modules/tickets/service";
import { buildPublicTrackingPath } from "@/modules/tickets/tracking-token";
import type { TicketStatus } from "@/types";
import {
  answerTelegramCallbackQuery,
  editTelegramMessage,
  getTelegramChatMember,
  getTelegramWebhookSecret,
  sendTelegramMessage,
} from "./client";
import {
  buildInventoryAdminUrl,
  buildTicketInlineKeyboard,
  formatDmIdCommandReplyHtml,
  formatHelpCommandReplyHtml,
  formatIdCommandReplyHtml,
  formatStatusCommandReplyHtml,
  formatTelegramActorName,
  formatTelegramTicketHtml,
} from "./formatter";
import { getConfiguredPortalOrigin, getTelegramRouting } from "./queue";
import type {
  TelegramCallbackQuery,
  TelegramMessage,
  TelegramRoutingMap,
  TelegramUpdate,
} from "./types";

const STATUS_PROGRESS_RANK: Record<TicketStatus, number> = {
  baru: 0,
  diproses: 1,
  selesai: 2,
  ditolak: 2,
  dibatalkan: 2,
};

function isStrictlyNewerTicketState(candidate: TicketRow, baseline: TicketRow): boolean {
  const candidateRank = STATUS_PROGRESS_RANK[candidate.status];
  const baselineRank = STATUS_PROGRESS_RANK[baseline.status];
  if (candidateRank !== baselineRank) {
    return candidateRank > baselineRank;
  }
  return candidate.updatedAt.getTime() > baseline.updatedAt.getTime();
}

const ACTIVE_MEMBER_STATUSES = new Set(["creator", "administrator", "member"]);
const GROUP_ADMIN_STATUSES = new Set(["creator", "administrator"]);
const TELEGRAM_COMMAND_RATE_LIMIT = 15;
const TELEGRAM_COMMAND_WINDOW_SECONDS = 300;
const UNAUTHORIZED_COMMAND_REPLY_HTML =
  "Perintah ini hanya tersedia di grup CP resmi atau melalui pesan pribadi pengurus yang akun Telegram-nya terdaftar di Admin Panel.";

/**
 * Constant-time comparison for webhook secret and cron secret headers.
 */
export function verifySecretToken(
  provided: string | null | undefined,
  expected: string | null,
): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function verifyTelegramWebhookHeader(headerValue: string | null): boolean {
  return verifySecretToken(headerValue, getTelegramWebhookSecret());
}

export interface ParsedTelegramCommand {
  command: "status" | "bantuan" | "id";
  arg: string;
}

/**
 * Parses `/status SRT-0001`, `/bantuan`, `/help`, `/start`, and `/id` (including `@botusername` suffix).
 */
export function parseTelegramCommand(rawText: string | undefined): ParsedTelegramCommand | null {
  if (!rawText) return null;
  const trimmed = rawText.trim();
  if (!trimmed.startsWith("/")) return null;

  const [head, ...rest] = trimmed.split(/\s+/);
  if (!head) return null;

  const baseCmd = head.slice(1).split("@")[0]?.toLowerCase() ?? "";
  const arg = rest.join(" ").trim();

  if (baseCmd === "status") return { command: "status", arg };
  if (baseCmd === "bantuan" || baseCmd === "help" || baseCmd === "start") {
    return { command: "bantuan", arg };
  }
  if (baseCmd === "id") return { command: "id", arg };

  return null;
}

export interface ParsedTicketCallback {
  action: "claim" | "complete";
  ticketId: number;
}

export function parseTicketCallbackData(rawData: string | undefined): ParsedTicketCallback | null {
  if (!rawData) return null;
  const match = /^ticket:(claim|complete):(\d+)$/.exec(rawData.trim());
  if (!match) return null;

  const action = match[1] as "claim" | "complete";
  const ticketId = Number(match[2]);
  if (!Number.isSafeInteger(ticketId) || ticketId <= 0) return null;

  return { action, ticketId };
}

function isEnabledCpChat(routing: TelegramRoutingMap, chatId: number): boolean {
  const chatIdStr = String(chatId);
  return Object.values(routing).some((entry) => entry.enabled && entry.chatId.trim() === chatIdStr);
}

function isAuthorizedChatForService(
  routing: TelegramRoutingMap,
  service: TicketRow["service"],
  chatId: number,
): boolean {
  const target = routing[service];
  return Boolean(target?.enabled && target.chatId.trim() === String(chatId));
}

/**
 * Real-time, non-cached group membership verification via Telegram `getChatMember` (DEC-026).
 * Strictly fail-closed: any network error, timeout, HTTP 4xx/5xx, malformed result, or status
 * outside `{"creator", "administrator", "member"}` returns `false`.
 */
async function verifyActiveGroupMember(chatId: number, userId: number): Promise<boolean> {
  try {
    const membership = await getTelegramChatMember({ chatId, userId });
    return Boolean(
      membership.ok &&
      typeof membership.result?.status === "string" &&
      ACTIVE_MEMBER_STATUSES.has(membership.result.status),
    );
  } catch {
    return false;
  }
}

async function verifyGroupAdmin(chatId: number, userId: number): Promise<boolean> {
  try {
    const membership = await getTelegramChatMember({ chatId, userId });
    return Boolean(
      membership.ok &&
      typeof membership.result?.status === "string" &&
      GROUP_ADMIN_STATUSES.has(membership.result.status),
    );
  } catch {
    return false;
  }
}

async function isAuthorizedCommandSender(message: TelegramMessage): Promise<boolean> {
  const from = message.from;
  if (!from || from.is_bot) return false;

  if (message.chat.type === "private") {
    const db = getDb();
    const [admin] = await db
      .select({ id: admins.id })
      .from(admins)
      .where(and(eq(admins.active, true), eq(admins.telegramUserId, from.id)))
      .limit(1);
    return Boolean(admin);
  }

  if (message.chat.type === "group" || message.chat.type === "supergroup") {
    const routing = await getTelegramRouting();
    if (!isEnabledCpChat(routing, message.chat.id)) {
      return false;
    }
    return verifyActiveGroupMember(message.chat.id, from.id);
  }

  return false;
}

async function handleBotCommand(message: TelegramMessage, origin: string): Promise<void> {
  const parsed = parseTelegramCommand(message.text);
  if (!parsed) return;

  const chatId = message.chat.id;
  const threadId = message.message_thread_id ?? null;

  // Rate-limit all bot commands per chat+sender to prevent Telegram Bot API quota abuse (F-35)
  const senderKey = `${chatId}:${message.from?.id ?? "unknown"}`;
  const rate = await checkRateLimit({
    namespace: "telegram:cmd",
    identifier: senderKey,
    limit: TELEGRAM_COMMAND_RATE_LIMIT,
    windowSeconds: TELEGRAM_COMMAND_WINDOW_SECONDS,
  });
  if (!rate.allowed) {
    return;
  }

  if (parsed.command === "bantuan") {
    await sendTelegramMessage({
      chatId,
      threadId,
      html: formatHelpCommandReplyHtml(),
      disableWebPagePreview: true,
    });
    return;
  }

  // NEW-01: `/id` onboarding flow:
  // - In private DM: returns ONLY the sender's own Telegram User ID (`from.id`) so admins can register it in Admin Panel.
  // - In group/supergroup (including unsaved new groups or upgraded supergroups): allowed ONLY for verified
  //   Telegram group admins (`creator`/`administrator` via fail-closed `getChatMember`), returning ONLY chat_id & thread_id.
  if (parsed.command === "id") {
    const from = message.from;
    if (!from || from.is_bot) {
      return;
    }

    if (message.chat.type === "private") {
      await sendTelegramMessage({
        chatId,
        threadId,
        html: formatDmIdCommandReplyHtml(from.id),
        disableWebPagePreview: true,
      });
      return;
    }

    if (message.chat.type === "group" || message.chat.type === "supergroup") {
      const isGroupAdmin = await verifyGroupAdmin(chatId, from.id);
      if (!isGroupAdmin) {
        await sendTelegramMessage({
          chatId,
          threadId,
          html: UNAUTHORIZED_COMMAND_REPLY_HTML,
          disableWebPagePreview: true,
        });
        return;
      }

      await sendTelegramMessage({
        chatId,
        threadId,
        html: formatIdCommandReplyHtml({
          chatId,
          threadId: message.message_thread_id,
        }),
        disableWebPagePreview: true,
      });
      return;
    }

    await sendTelegramMessage({
      chatId,
      threadId,
      html: UNAUTHORIZED_COMMAND_REPLY_HTML,
      disableWebPagePreview: true,
    });
    return;
  }

  // F-35: `/status` is strictly restricted to active members in official enabled CP groups
  // or private DMs from active admins whose `telegram_user_id` is registered in `public.admins`.
  // Unauthorized senders always receive an identical uniform response without revealing ticket existence.
  const authorized = await isAuthorizedCommandSender(message);
  if (!authorized) {
    await sendTelegramMessage({
      chatId,
      threadId,
      html: UNAUTHORIZED_COMMAND_REPLY_HTML,
      disableWebPagePreview: true,
    });
    return;
  }

  if (parsed.command === "status") {
    const rawTrackingSlug = parsed.arg.split(/\s+/)[0]?.trim() ?? "";
    if (!rawTrackingSlug) {
      await sendTelegramMessage({
        chatId,
        threadId,
        html: "Sertakan kode lacak lengkap setelah perintah, contoh: <code>/status SRT-0001-k7m2x9q4</code>.",
        disableWebPagePreview: true,
      });
      return;
    }

    const ticket = await getPublicTicketByTrackingCode(rawTrackingSlug);
    if (!ticket) {
      await sendTelegramMessage({
        chatId,
        threadId,
        html: "Tiket tidak ditemukan. Pastikan kamu memasukkan kode lacak lengkap (contoh: <code>/status SRT-0001-k7m2x9q4</code>).",
        disableWebPagePreview: true,
      });
      return;
    }

    const trackingUrl = `${origin}/lacak/${ticket.publicTrackingCode}`;
    await sendTelegramMessage({
      chatId,
      threadId,
      html: formatStatusCommandReplyHtml({ ticket, trackingUrl }),
      disableWebPagePreview: true,
    });
  }
}

async function handleCallbackQuery(callback: TelegramCallbackQuery, origin: string): Promise<void> {
  const parsed = parseTicketCallbackData(callback.data);
  if (!parsed) {
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Aksi tombol tidak dikenali.",
    });
    return;
  }

  const msg = callback.message;
  if (!msg) {
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Pesan tiket tidak ditemukan.",
      showAlert: true,
    });
    return;
  }

  if (callback.from.is_bot) {
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Akun bot tidak dapat mengambil tiket.",
      showAlert: true,
    });
    return;
  }

  const chatId = msg.chat.id;
  const messageId = msg.message_id;

  // 1. Verify the callback originates from an active (enabled=true) configured CP Telegram group
  const routing = await getTelegramRouting();
  if (!isEnabledCpChat(routing, chatId)) {
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Grup ini tidak aktif atau tidak terdaftar sebagai grup CP resmi di pengaturan portal.",
      showAlert: true,
    });
    return;
  }

  // 2. Verify the presser is an active member of that CP Telegram group (real-time, fail-closed — DEC-026)
  const isActiveMember = await verifyActiveGroupMember(chatId, callback.from.id);
  if (!isActiveMember) {
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Hanya anggota aktif grup CP yang dapat memperbarui status tiket.",
      showAlert: true,
    });
    return;
  }

  const actorName = formatTelegramActorName(callback.from);
  const db = getDb();

  const txOutcome = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(tickets)
      .where(eq(tickets.id, parsed.ticketId))
      .limit(1);

    if (!existing) {
      return { kind: "not_found" as const };
    }

    // 3. Verify this chat is explicitly enabled and routed for this ticket's service
    if (!isAuthorizedChatForService(routing, existing.service, chatId)) {
      return { kind: "wrong_service_chat" as const };
    }

    // 4. DEC-021 (Option a): INV-* tickets are managed exclusively via Admin > Inventaris
    if (existing.service === "inventaris") {
      return { kind: "inventory_managed_in_admin" as const, ticket: existing };
    }

    if (parsed.action === "claim") {
      if (existing.status === "diproses") {
        return {
          kind: "already_claimed" as const,
          ticket: existing,
        };
      }
      if (existing.status !== "baru") {
        return {
          kind: "already_closed" as const,
          ticket: existing,
        };
      }

      const [updated] = await tx
        .update(tickets)
        .set({
          status: "diproses",
          assignedName: actorName,
          updatedAt: sql`now()`,
        })
        .where(and(eq(tickets.id, parsed.ticketId), eq(tickets.status, "baru")))
        .returning();

      if (!updated) {
        return { kind: "conflict" as const };
      }

      await tx.insert(ticketEvents).values({
        ticketId: updated.id,
        type: "assigned",
        fromStatus: "baru",
        toStatus: "diproses",
        actorType: "telegram_cp",
        actorName,
        note: `Tiket diambil oleh ${actorName} melalui Telegram.`,
        isPublic: true,
      });

      return { kind: "updated" as const, ticket: updated };
    }

    // action === "complete"
    if (existing.status === "selesai") {
      return { kind: "already_done" as const, ticket: existing };
    }
    if (existing.status === "ditolak" || existing.status === "dibatalkan") {
      return { kind: "already_closed" as const, ticket: existing };
    }

    const finalAssignee = existing.assignedName ?? actorName;
    const [updated] = await tx
      .update(tickets)
      .set({
        status: "selesai",
        assignedName: finalAssignee,
        completedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(tickets.id, parsed.ticketId), inArray(tickets.status, ["baru", "diproses"])))
      .returning();

    if (!updated) {
      return { kind: "conflict" as const };
    }

    await tx.insert(ticketEvents).values({
      ticketId: updated.id,
      type: "status_changed",
      fromStatus: existing.status,
      toStatus: "selesai",
      actorType: "telegram_cp",
      actorName,
      note: `Tiket ditandai selesai oleh ${actorName} melalui Telegram.`,
      isPublic: true,
    });

    return { kind: "updated" as const, ticket: updated };
  });

  if (txOutcome.kind === "not_found") {
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Tiket sudah tidak ada di database.",
      showAlert: true,
    });
    return;
  }

  if (txOutcome.kind === "wrong_service_chat") {
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Grup ini tidak berwenang mengelola layanan tiket tersebut atau routing layanan sedang nonaktif.",
      showAlert: true,
    });
    return;
  }

  if (txOutcome.kind === "conflict") {
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Status tiket baru saja diperbarui pengurus lain. Coba muat ulang.",
    });
    return;
  }

  const syncTelegramMessage = async (initialTicket: TicketRow) => {
    let targetTicket = initialTicket;

    // Two-phase monotonic guard against out-of-order `editMessageText` races (F-38):
    // - Pass 0 skips immediately if a strictly newer ticket state already committed before we edit.
    // - After `editTelegramMessage` returns, re-checks the locked ticket row; if a newer transition
    //   committed while our HTTP edit was in flight, refuses to downgrade `telegram_notifications`
    //   and issues one catch-up edit with the latest ticket state so Telegram & DB stay monotonic.
    for (let pass = 0; pass < 2; pass++) {
      const [latestBefore] = await db
        .select()
        .from(tickets)
        .where(eq(tickets.id, targetTicket.id))
        .limit(1);

      if (!latestBefore) return;

      if (pass === 0 && isStrictlyNewerTicketState(latestBefore, targetTicket)) {
        // A newer callback already committed and owns updating the Telegram message
        return;
      }

      const renderedTicket = pass === 0 ? targetTicket : latestBefore;
      const trackingUrl = `${origin}${buildPublicTrackingPath(renderedTicket.code, renderedTicket.publicToken)}`;
      const adminUrl = `${origin}/admin/tiket/${renderedTicket.id}`;
      const inventoryAdminUrl =
        renderedTicket.service === "inventaris"
          ? buildInventoryAdminUrl(origin, renderedTicket.status)
          : undefined;
      const nextHtml = formatTelegramTicketHtml({
        ticket: renderedTicket,
        trackingUrl,
        adminUrl,
        inventoryAdminUrl,
      });
      const nextMarkup = buildTicketInlineKeyboard({
        ticketId: renderedTicket.id,
        status: renderedTicket.status,
        adminUrl,
        trackingUrl,
        service: renderedTicket.service,
        inventoryAdminUrl,
      });

      await editTelegramMessage({
        chatId,
        messageId,
        html: nextHtml,
        replyMarkup: nextMarkup,
      });

      const postCheck = await db.transaction(async (tx) => {
        const [freshTicket] = await tx
          .select()
          .from(tickets)
          .where(eq(tickets.id, renderedTicket.id))
          .for("update")
          .limit(1);

        if (!freshTicket) {
          return { stale: false as const };
        }

        if (isStrictlyNewerTicketState(freshTicket, renderedTicket)) {
          return { stale: true as const, newerTicket: freshTicket };
        }

        await tx
          .update(telegramNotifications)
          .set({
            payloadHtml: nextHtml,
            replyMarkup: nextMarkup as Record<string, unknown> | null,
            updatedAt: sql`now()`,
          })
          .where(
            and(
              eq(telegramNotifications.chatId, String(chatId)),
              eq(telegramNotifications.messageId, messageId),
            ),
          );

        return { stale: false as const };
      });

      if (!postCheck.stale) {
        return;
      }

      // A newer status committed while our slow edit was in flight -> send catch-up edit with latest state
      targetTicket = postCheck.newerTicket;
    }
  };

  if (txOutcome.kind === "inventory_managed_in_admin") {
    await syncTelegramMessage(txOutcome.ticket);
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Status tiket inventaris dikelola di menu Admin > Inventaris agar peminjaman dan stok tetap sinkron.",
      showAlert: true,
    });
    return;
  }

  if (txOutcome.kind === "already_claimed") {
    await syncTelegramMessage(txOutcome.ticket);
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: `Tiket sudah diambil oleh ${txOutcome.ticket.assignedName ?? "pengurus lain"}.`,
    });
    return;
  }

  if (txOutcome.kind === "already_done") {
    await syncTelegramMessage(txOutcome.ticket);
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: "Tiket ini sudah ditandai selesai.",
    });
    return;
  }

  if (txOutcome.kind === "already_closed") {
    await syncTelegramMessage(txOutcome.ticket);
    await answerTelegramCallbackQuery({
      callbackQueryId: callback.id,
      text: `Tiket sudah ditutup (${txOutcome.ticket.status}).`,
    });
    return;
  }

  // Updated successfully — refresh the Telegram message & show confirmation toast
  await syncTelegramMessage(txOutcome.ticket);
  await answerTelegramCallbackQuery({
    callbackQueryId: callback.id,
    text:
      parsed.action === "claim"
        ? `Tiket ${txOutcome.ticket.code} diambil oleh ${actorName}.`
        : `Tiket ${txOutcome.ticket.code} ditandai selesai.`,
  });
}

export async function processTelegramWebhookUpdate(
  update: TelegramUpdate,
  requestOrigin?: string,
): Promise<void> {
  const origin = getConfiguredPortalOrigin(requestOrigin);

  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query, origin);
    return;
  }

  if (update.message?.text) {
    await handleBotCommand(update.message, origin);
  }
}
