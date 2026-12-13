import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { telegramNotifications, tickets, type TicketRow } from "@/db/schema";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSettingValue, setSettingValue } from "@/lib/settings";
import { buildPublicTrackingPath } from "@/modules/tickets/tracking-token";
import type { ServiceType } from "@/types";
import { isTelegramConfigured, sendTelegramMessage } from "./client";
import {
  buildInventoryAdminUrl,
  buildTicketInlineKeyboard,
  formatTelegramTicketHtml,
} from "./formatter";
import {
  DEFAULT_TELEGRAM_ROUTING,
  type TelegramInlineKeyboardMarkup,
  type TelegramRoutingMap,
} from "./types";

// Exponential retry backoff schedule (seconds): 1m, 5m, 15m, 30m, 60m
const RETRY_BACKOFF_SECONDS = [60, 300, 900, 1800, 3600] as const;

// Telegram Bot API hard limit is 20 messages/minute per group.
// Default pacing cap is 18/min/group to leave headroom for inline button edits & commands (F-16).
const DEFAULT_TELEGRAM_GROUP_PACE_PER_MINUTE = 18;

function getTelegramGroupPaceLimit(): number {
  const raw = process.env.TELEGRAM_GROUP_PACE_PER_MINUTE?.trim();
  if (!raw) return DEFAULT_TELEGRAM_GROUP_PACE_PER_MINUTE;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_TELEGRAM_GROUP_PACE_PER_MINUTE;
  return Math.min(parsed, 19);
}

export function getRetryDelaySeconds(attemptNumber: number): number {
  const index = Math.min(Math.max(attemptNumber - 1, 0), RETRY_BACKOFF_SECONDS.length - 1);
  return RETRY_BACKOFF_SECONDS[index] ?? 3600;
}

export async function getTelegramRouting(): Promise<TelegramRoutingMap> {
  const raw = await getSettingValue<Partial<TelegramRoutingMap>>(
    "telegram_routing",
    DEFAULT_TELEGRAM_ROUTING,
  );
  return {
    surat: { ...DEFAULT_TELEGRAM_ROUTING.surat, ...(raw?.surat ?? {}) },
    desain: { ...DEFAULT_TELEGRAM_ROUTING.desain, ...(raw?.desain ?? {}) },
    konsul: { ...DEFAULT_TELEGRAM_ROUTING.konsul, ...(raw?.konsul ?? {}) },
    inventaris: { ...DEFAULT_TELEGRAM_ROUTING.inventaris, ...(raw?.inventaris ?? {}) },
  };
}

export async function saveTelegramRouting(
  routing: TelegramRoutingMap,
  updatedByAdminId: number,
): Promise<void> {
  await setSettingValue({
    key: "telegram_routing",
    value: routing,
    updatedByAdminId,
  });
}

export function getConfiguredPortalOrigin(fallbackOrigin?: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && configured.startsWith("http")) {
    return configured.replace(/\/$/, "");
  }
  return (fallbackOrigin ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Enqueues a `new_ticket` notification into `telegram_notifications` (outbox pattern).
 * Safely skips if routing for the service is disabled or unconfigured.
 * Protected from duplicate rows by partial unique index `telegram_notifications_new_ticket_uidx`.
 */
export async function enqueueNewTicketTelegramNotification(params: {
  ticket: TicketRow;
  origin: string;
}): Promise<{ enqueued: true; notificationId: number } | { enqueued: false; reason: string }> {
  const routing = await getTelegramRouting();
  const target = routing[params.ticket.service];

  if (!target?.enabled || !target.chatId.trim()) {
    return { enqueued: false, reason: "routing_disabled" };
  }

  const cleanOrigin = params.origin.replace(/\/$/, "");
  const trackingUrl = `${cleanOrigin}${buildPublicTrackingPath(params.ticket.code, params.ticket.publicToken)}`;
  const adminUrl = `${cleanOrigin}/admin/tiket/${params.ticket.id}`;
  const inventoryAdminUrl =
    params.ticket.service === "inventaris"
      ? buildInventoryAdminUrl(cleanOrigin, params.ticket.status)
      : undefined;

  const payloadHtml = formatTelegramTicketHtml({
    ticket: params.ticket,
    trackingUrl,
    adminUrl,
    inventoryAdminUrl,
  });
  const replyMarkup = buildTicketInlineKeyboard({
    ticketId: params.ticket.id,
    status: params.ticket.status,
    adminUrl,
    trackingUrl,
    service: params.ticket.service,
    inventoryAdminUrl,
  });

  const db = getDb();
  const [inserted] = await db
    .insert(telegramNotifications)
    .values({
      ticketId: params.ticket.id,
      notificationType: "new_ticket",
      chatId: target.chatId.trim(),
      threadId: target.threadId,
      payloadHtml,
      replyMarkup: replyMarkup as Record<string, unknown> | null,
      status: "pending",
    })
    .onConflictDoNothing()
    .returning({ id: telegramNotifications.id });

  if (!inserted) {
    return { enqueued: false, reason: "already_enqueued" };
  }

  return { enqueued: true, notificationId: inserted.id };
}

interface ClaimedNotificationRow {
  id: number;
  chat_id: string;
  thread_id: number | null;
  payload_html: string;
  reply_markup: TelegramInlineKeyboardMarkup | null;
  attempts: number;
  max_attempts: number;
}

/**
 * Recovers rows stuck in `processing` for > 5 minutes (per DEC-009), atomically claims
 * due `pending` rows via `FOR UPDATE SKIP LOCKED`, and attempts Telegram delivery.
 */
export async function processTelegramRetryQueue(options?: {
  limit?: number;
  onlyId?: number;
  maxDurationMs?: number;
}): Promise<{
  processed: number;
  sent: number;
  failed: number;
  deferred: number;
  released: number;
  timedOut: boolean;
  skippedConfig: boolean;
}> {
  if (!isTelegramConfigured()) {
    return {
      processed: 0,
      sent: 0,
      failed: 0,
      deferred: 0,
      released: 0,
      timedOut: false,
      skippedConfig: true,
    };
  }

  const db = getDb();
  const limit = Math.min(Math.max(options?.limit ?? 15, 1), 50);
  const groupPaceLimit = getTelegramGroupPaceLimit();
  const deadlineMs =
    typeof options?.maxDurationMs === "number" && options.maxDurationMs > 0
      ? Date.now() + options.maxDurationMs
      : null;

  // 1a. Mark stale `processing` rows that already reached `max_attempts` directly as `failed` (F-36 / DEC-009)
  await db.execute(sql`
    update public.telegram_notifications
    set status = 'failed',
        last_error = coalesce(last_error, 'Marked failed after stale processing reached max_attempts'),
        updated_at = now()
    where status = 'processing'
      and updated_at < now() - interval '5 minutes'
      and attempts >= max_attempts
  `);

  // 1b. Recover ONLY stale `processing` rows that still have remaining attempts (`attempts < max_attempts`)
  await db.execute(sql`
    update public.telegram_notifications
    set status = 'pending',
        next_retry_at = now(),
        last_error = coalesce(last_error, 'Recovered from stale processing state'),
        updated_at = now()
    where status = 'processing'
      and updated_at < now() - interval '5 minutes'
      and attempts < max_attempts
  `);

  // 2. Atomically claim due pending rows without double-delivery across concurrent invocations
  const claimedRows = options?.onlyId
    ? await db.execute(sql`
        update public.telegram_notifications
        set status = 'processing', updated_at = now()
        where id = ${options.onlyId}
          and status = 'pending'
          and attempts < max_attempts
        returning id, chat_id, thread_id, payload_html, reply_markup, attempts, max_attempts
      `)
    : await db.execute(sql`
        with due as (
          select id
          from public.telegram_notifications
          where status = 'pending'
            and next_retry_at <= now()
            and attempts < max_attempts
          order by next_retry_at asc
          limit ${limit}
          for update skip locked
        )
        update public.telegram_notifications as tn
        set status = 'processing', updated_at = now()
        from due
        where tn.id = due.id
        returning tn.id, tn.chat_id, tn.thread_id, tn.payload_html, tn.reply_markup, tn.attempts, tn.max_attempts
      `);

  const rows = claimedRows as unknown as ClaimedNotificationRow[];
  let sent = 0;
  let failed = 0;
  let deferred = 0;
  let released = 0;
  let timedOut = false;

  for (let i = 0; i < rows.length; i++) {
    if (deadlineMs !== null && Date.now() >= deadlineMs) {
      const remainingIds = rows.slice(i).map((r) => Number(r.id));
      if (remainingIds.length > 0) {
        await db
          .update(telegramNotifications)
          .set({
            status: "pending",
            nextRetryAt: sql`now()`,
            updatedAt: sql`now()`,
          })
          .where(
            and(
              inArray(telegramNotifications.id, remainingIds),
              eq(telegramNotifications.status, "processing"),
            ),
          );
        released = remainingIds.length;
      }
      timedOut = true;
      break;
    }

    const row = rows[i]!;
    // Enforce atomic per-group per-minute pacing strictly below Telegram's 20 msg/min group limit
    const pace = await checkRateLimit({
      namespace: "telegram:group:pace",
      identifier: row.chat_id,
      limit: groupPaceLimit,
      windowSeconds: 60,
    });

    if (!pace.allowed) {
      deferred += 1;
      await db
        .update(telegramNotifications)
        .set({
          status: "pending",
          nextRetryAt: sql`now() + (${pace.retryAfterSeconds} || ' seconds')::interval`,
          updatedAt: sql`now()`,
        })
        .where(eq(telegramNotifications.id, Number(row.id)));
      continue;
    }

    const nextAttempt = Number(row.attempts) + 1;
    const delivery = await sendTelegramMessage({
      chatId: row.chat_id,
      threadId: row.thread_id,
      html: row.payload_html,
      replyMarkup: row.reply_markup,
      disableWebPagePreview: true,
    });

    if (delivery.ok) {
      sent += 1;
      await db
        .update(telegramNotifications)
        .set({
          status: "sent",
          messageId: delivery.result.message_id,
          attempts: nextAttempt,
          lastError: null,
          sentAt: sql`now()`,
          updatedAt: sql`now()`,
        })
        .where(eq(telegramNotifications.id, Number(row.id)));
    } else {
      failed += 1;
      const exhausted = nextAttempt >= Number(row.max_attempts);
      // Honor Telegram 429 `parameters.retry_after` strictly instead of fixed backoff (F-16)
      const delaySec =
        delivery.errorCode === 429 &&
        typeof delivery.retryAfterSeconds === "number" &&
        delivery.retryAfterSeconds > 0
          ? Math.min(Math.max(Math.ceil(delivery.retryAfterSeconds), 1), 86_400)
          : getRetryDelaySeconds(nextAttempt);

      await db
        .update(telegramNotifications)
        .set({
          status: exhausted ? "failed" : "pending",
          attempts: nextAttempt,
          lastError: delivery.error,
          nextRetryAt: exhausted ? sql`now()` : sql`now() + (${delaySec} || ' seconds')::interval`,
          updatedAt: sql`now()`,
        })
        .where(eq(telegramNotifications.id, Number(row.id)));
    }
  }

  return {
    processed: sent + failed + deferred,
    sent,
    failed,
    deferred,
    released,
    timedOut,
    skippedConfig: false,
  };
}

export const OPPORTUNISTIC_DRAIN_LIMIT = 5;
export const OPPORTUNISTIC_TIME_BUDGET_MS = 5_000;
export const OPPORTUNISTIC_LEASE_SECONDS = 15;

/**
 * Non-blocking post-submit Telegram dispatcher intended strictly for Next.js `after()` (F-37 / DEC-025):
 * 1. Immediately delivers the newly created notification (`primaryNotificationId`) if present.
 * 2. Acquires an atomic PostgreSQL lease (`rate_limits`, 15s > 5s budget) so concurrent submits do not run
 *    redundant parallel backlog sweeps, then opportunistically drains at most 5 due `pending` rows within
 *    a strict 5-second wall-clock budget, protected by `FOR UPDATE SKIP LOCKED` (100% safe on Supavisor
 *    Transaction Pooler). Any claimed rows left over when the budget expires are released immediately back
 *    to `pending` so they never sit stuck in `processing`.
 */
export async function processTelegramOpportunisticAfterSubmit(
  primaryNotificationId?: number,
  options?: {
    limit?: number;
    maxDurationMs?: number;
    leaseSeconds?: number;
  },
): Promise<{
  primarySent: number;
  backlogProcessed: number;
  backlogSent: number;
  backlogReleased: number;
  backlogTimedOut: boolean;
  skippedLease: boolean;
}> {
  if (!isTelegramConfigured()) {
    return {
      primarySent: 0,
      backlogProcessed: 0,
      backlogSent: 0,
      backlogReleased: 0,
      backlogTimedOut: false,
      skippedLease: true,
    };
  }

  let primarySent = 0;
  if (primaryNotificationId) {
    const primary = await processTelegramRetryQueue({ onlyId: primaryNotificationId });
    primarySent = primary.sent;
  }

  const limit = Math.min(Math.max(options?.limit ?? OPPORTUNISTIC_DRAIN_LIMIT, 1), 10);
  const maxDurationMs = Math.min(
    Math.max(options?.maxDurationMs ?? OPPORTUNISTIC_TIME_BUDGET_MS, 50),
    10_000,
  );
  // Guarantee lease duration always strictly exceeds the drain wall-clock budget
  const requestedLeaseSeconds = options?.leaseSeconds ?? OPPORTUNISTIC_LEASE_SECONDS;
  const effectiveLeaseSeconds = Math.max(
    requestedLeaseSeconds,
    Math.ceil(maxDurationMs / 1000) + 5,
  );

  const lease = await checkRateLimit({
    namespace: "telegram:opportunistic:drain",
    identifier: "global",
    limit: 1,
    windowSeconds: effectiveLeaseSeconds,
  });

  if (!lease.allowed) {
    return {
      primarySent,
      backlogProcessed: 0,
      backlogSent: 0,
      backlogReleased: 0,
      backlogTimedOut: false,
      skippedLease: true,
    };
  }

  const backlog = await processTelegramRetryQueue({ limit, maxDurationMs });
  return {
    primarySent,
    backlogProcessed: backlog.processed,
    backlogSent: backlog.sent,
    backlogReleased: backlog.released,
    backlogTimedOut: backlog.timedOut,
    skippedLease: false,
  };
}

export interface TelegramNotificationLogItem {
  id: number;
  ticketId: number | null;
  ticketCode: string | null;
  ticketService: ServiceType | null;
  notificationType: string;
  chatId: string;
  threadId: number | null;
  messageId: number | null;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
}

export async function listRecentTelegramNotifications(
  limit = 25,
): Promise<TelegramNotificationLogItem[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: telegramNotifications.id,
      ticketId: telegramNotifications.ticketId,
      ticketCode: tickets.code,
      ticketService: tickets.service,
      notificationType: telegramNotifications.notificationType,
      chatId: telegramNotifications.chatId,
      threadId: telegramNotifications.threadId,
      messageId: telegramNotifications.messageId,
      status: telegramNotifications.status,
      attempts: telegramNotifications.attempts,
      maxAttempts: telegramNotifications.maxAttempts,
      lastError: telegramNotifications.lastError,
      sentAt: telegramNotifications.sentAt,
      createdAt: telegramNotifications.createdAt,
    })
    .from(telegramNotifications)
    .leftJoin(tickets, eq(telegramNotifications.ticketId, tickets.id))
    .orderBy(desc(telegramNotifications.createdAt))
    .limit(limit);

  return rows.map((r) => ({
    ...r,
    sentAt: r.sentAt ? r.sentAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function resetNotificationForManualRetry(notificationId: number): Promise<boolean> {
  const db = getDb();
  const [updated] = await db
    .update(telegramNotifications)
    .set({
      status: "pending",
      attempts: 0,
      nextRetryAt: sql`now()`,
      lastError: null,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(telegramNotifications.id, notificationId),
        // F-36: Never reset rows that are already `sent` or actively `processing`
        inArray(telegramNotifications.status, ["failed", "pending"]),
      ),
    )
    .returning({ id: telegramNotifications.id });

  return Boolean(updated);
}

export async function getTelegramNotificationStatus(
  notificationId: number,
): Promise<"pending" | "processing" | "sent" | "failed" | null> {
  const db = getDb();
  const [row] = await db
    .select({ status: telegramNotifications.status })
    .from(telegramNotifications)
    .where(eq(telegramNotifications.id, notificationId))
    .limit(1);
  return row?.status ?? null;
}
