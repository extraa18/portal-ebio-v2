import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// =============================================================================
// Enums
// =============================================================================

export const adminRoleEnum = pgEnum("admin_role", ["admin", "operator"]);

export const serviceTypeEnum = pgEnum("service_type", ["surat", "desain", "konsul", "inventaris"]);

export const ticketStatusEnum = pgEnum("ticket_status", [
  "baru",
  "diproses",
  "selesai",
  "ditolak",
  "dibatalkan",
]);

export const ticketEventTypeEnum = pgEnum("ticket_event_type", [
  "created",
  "status_changed",
  "assigned",
  "internal_note",
  "retention_hold_toggled",
  "anonymized",
  "telegram_action",
]);

export const telegramNotificationTypeEnum = pgEnum("telegram_notification_type", [
  "new_ticket",
  "overdue_reminder",
  "problem_report",
]);

export const notificationStatusEnum = pgEnum("notification_status", [
  "pending",
  "processing",
  "sent",
  "failed",
]);

export const itemConditionEnum = pgEnum("item_condition", [
  "baik",
  "rusak_ringan",
  "perbaikan",
  "tidak_layak",
]);

export const loanStatusEnum = pgEnum("loan_status", [
  "pending_approval",
  "borrowed",
  "returned",
  "cancelled",
]);

// =============================================================================
// 1. Admin Whitelist & Dynamic Settings
// =============================================================================

/**
 * Whitelisted Google accounts allowed to access the Admin Panel and act on tickets.
 * Deactivation uses `active = false` so historical ticket & audit references remain intact.
 */
export const admins = pgTable(
  "admins",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: adminRoleEnum("role").notNull().default("operator"),
    // Optional Telegram numeric user ID for verifying inline button claims/completions
    telegramUserId: bigint("telegram_user_id", { mode: "number" }),
    telegramUsername: text("telegram_username"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("admins_email_lower_uidx").on(sql`lower(${t.email})`),
    uniqueIndex("admins_telegram_user_id_uidx")
      .on(t.telegramUserId)
      .where(sql`${t.telegramUserId} is not null`),
    check("admins_email_normalized_chk", sql`${t.email} = lower(trim(${t.email}))`),
  ],
).enableRLS();

/**
 * Dynamic operational configuration managed via Admin Panel (zero hardcode for
 * departments, letter types, CP contacts, Telegram group/topic IDs, retention rules,
 * reserved slugs, blocked domains, and inventory approval toggle).
 */
export const settings = pgTable(
  "settings",
  {
    key: text("key").primaryKey(),
    value: jsonb("value").notNull(),
    description: text("description"),
    updatedBy: bigint("updated_by", { mode: "number" }).references(() => admins.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("settings_updated_by_idx").on(t.updatedBy)],
).enableRLS();

// =============================================================================
// 2. Tickets, Race-Safe Counters & Audit Trail
// =============================================================================

/**
 * Atomic per-service sequence counter for human-readable ticket codes
 * (SRT-0001, DSN-0001, KSL-0001, INV-0001).
 * Incremented inside the ticket-creation transaction via row-level lock (`UPDATE ... RETURNING`)
 * to prevent duplicate codes under concurrent submissions.
 */
export const ticketCounters = pgTable(
  "ticket_counters",
  {
    service: serviceTypeEnum("service").primaryKey(),
    prefix: text("prefix").notNull(),
    lastNumber: integer("last_number").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ticket_counters_prefix_uidx").on(t.prefix),
    check("ticket_counters_last_number_nonneg_chk", sql`${t.lastNumber} >= 0`),
  ],
).enableRLS();

/**
 * Unified ticket ledger for all SOP services (Surat, Request Desain, Konsul Desain, Inventaris).
 * Flexible form fields live in `payload` (validated server-side with Zod) so form changes
 * do not require schema migrations.
 */
export const tickets = pgTable(
  "tickets",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    code: text("code").notNull(),
    // Cryptographic 8-char suffix required for public /lacak/[code]-[token] access (DEC-024 / F-15)
    publicToken: text("public_token").notNull(),
    service: serviceTypeEnum("service").notNull(),
    status: ticketStatusEnum("status").notNull().default("baru"),
    // Short public-safe summary (e.g., event name / loan purpose) shown on /lacak/[code]
    title: text("title").notNull(),
    department: text("department"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    // Nullable after automated 6-month contact anonymization (PRD Section 13)
    requesterName: text("requester_name"),
    requesterContact: text("requester_contact"),
    assignedTo: bigint("assigned_to", { mode: "number" }).references(() => admins.id, {
      onDelete: "set null",
    }),
    // Denormalized handler name (also supports Telegram CP claims before account linking)
    assignedName: text("assigned_name"),
    // Event/letter deadline, publication target date, or inventory due date
    dueDate: date("due_date"),
    // Retention & Privacy controls (PRD Section 13)
    retainPermanently: boolean("retain_permanently").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    contactAnonymizedAt: timestamp("contact_anonymized_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tickets_code_uidx").on(t.code),
    uniqueIndex("tickets_public_token_uidx").on(t.publicToken),
    check(
      "tickets_public_token_format_chk",
      sql`${t.publicToken} ~ '^[abcdefghjkmnpqrstuvwxyz23456789]{8}$'`,
    ),
    index("tickets_service_status_created_idx").on(t.service, t.status, t.createdAt.desc()),
    index("tickets_status_created_idx").on(t.status, t.createdAt.desc()),
    index("tickets_department_idx")
      .on(t.department)
      .where(sql`${t.department} is not null`),
    index("tickets_assigned_to_idx").on(t.assignedTo),
    index("tickets_due_date_idx")
      .on(t.dueDate)
      .where(sql`${t.dueDate} is not null`),
    // Partial indexes for fast daily data-retention cron scans (PRD Section 13)
    index("tickets_retention_anonymize_idx")
      .on(t.completedAt)
      .where(
        sql`${t.contactAnonymizedAt} is null and ${t.retainPermanently} = false and ${t.completedAt} is not null`,
      ),
    index("tickets_retention_purge_idx")
      .on(t.createdAt)
      .where(sql`${t.retainPermanently} = false`),
  ],
).enableRLS();

/**
 * Immutable audit trail of ticket lifecycle changes, assignments, and internal notes.
 * Cascades on ticket deletion per PRD Section 13.
 */
export const ticketEvents = pgTable(
  "ticket_events",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    ticketId: bigint("ticket_id", { mode: "number" })
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    type: ticketEventTypeEnum("type").notNull(),
    fromStatus: ticketStatusEnum("from_status"),
    toStatus: ticketStatusEnum("to_status"),
    actorType: text("actor_type").notNull().default("system"),
    actorAdminId: bigint("actor_admin_id", { mode: "number" }).references(() => admins.id, {
      onDelete: "set null",
    }),
    actorName: text("actor_name").notNull(),
    note: text("note"),
    // Only public milestones (isPublic = true) are shown on /lacak/[code]
    isPublic: boolean("is_public").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ticket_events_ticket_created_idx").on(t.ticketId, t.createdAt.asc()),
    index("ticket_events_actor_admin_idx").on(t.actorAdminId),
    check(
      "ticket_events_actor_type_chk",
      sql`${t.actorType} in ('requester', 'admin', 'telegram_cp', 'system')`,
    ),
  ],
).enableRLS();

// =============================================================================
// 3. Telegram Notification Outbox & Inline Message Tracking
// =============================================================================

/**
 * Outbox + retry queue + message tracker for Telegram Bot notifications (PRD Section 4.4).
 * Ensures ticket submission never fails when Telegram API is unreachable, supports
 * `FOR UPDATE SKIP LOCKED` retries, and records `chat_id`/`message_id` for editing
 * inline buttons (Ambil / Selesai).
 */
export const telegramNotifications = pgTable(
  "telegram_notifications",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    ticketId: bigint("ticket_id", { mode: "number" }).references(() => tickets.id, {
      onDelete: "cascade",
    }),
    notificationType: telegramNotificationTypeEnum("notification_type").notNull(),
    // Stored as text to safely represent negative Telegram supergroup IDs (-100...)
    chatId: text("chat_id").notNull(),
    threadId: integer("thread_id"),
    // Populated after Telegram sendMessage succeeds; used by editMessageText on Ambil/Selesai
    messageId: bigint("message_id", { mode: "number" }),
    payloadHtml: text("payload_html").notNull(),
    replyMarkup: jsonb("reply_markup").$type<Record<string, unknown> | null>(),
    status: notificationStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }).notNull().defaultNow(),
    lastError: text("last_error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("telegram_notifications_ticket_id_idx").on(t.ticketId),
    uniqueIndex("telegram_notifications_new_ticket_uidx")
      .on(t.ticketId)
      .where(sql`${t.notificationType} = 'new_ticket' and ${t.ticketId} is not null`),
    index("telegram_notifications_queue_idx")
      .on(t.nextRetryAt)
      .where(sql`${t.status} = 'pending'`),
    index("telegram_notifications_chat_msg_idx")
      .on(t.chatId, t.messageId)
      .where(sql`${t.messageId} is not null`),
    check("telegram_notifications_attempts_nonneg_chk", sql`${t.attempts} >= 0`),
    check("telegram_notifications_max_attempts_pos_chk", sql`${t.maxAttempts} > 0`),
  ],
).enableRLS();

// =============================================================================
// 4. URL Shortener & Privacy-Safe Analytics
// =============================================================================

/**
 * Permanent shortlinks served from the root domain (e.g., <portal-domain>/[slug]).
 * Kept permanently until manually deleted so printed posters stay functional (PRD Section 13).
 */
export const links = pgTable(
  "links",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    slug: text("slug").notNull(),
    targetUrl: text("target_url").notNull(),
    title: text("title"),
    createdByAdminId: bigint("created_by_admin_id", { mode: "number" }).references(
      () => admins.id,
      { onDelete: "set null" },
    ),
    // Salted SHA-256 hash for abuse auditing; never raw IP
    creatorIpHash: text("creator_ip_hash"),
    // Denormalized lifetime counter (preserved even after 12-month click rollup)
    clickCount: integer("click_count").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("links_slug_uidx").on(t.slug),
    index("links_active_created_idx").on(t.active, t.createdAt.desc()),
    index("links_created_by_admin_idx").on(t.createdByAdminId),
    check("links_slug_format_chk", sql`${t.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`),
    check("links_target_url_scheme_chk", sql`${t.targetUrl} ~* '^https?://'`),
    check("links_click_count_nonneg_chk", sql`${t.clickCount} >= 0`),
  ],
).enableRLS();

/**
 * Raw shortlink click telemetry kept for 12 months (configurable in settings),
 * then summarized into `link_daily_stats` and deleted by the daily retention cron.
 */
export const linkClicks = pgTable(
  "link_clicks",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    linkId: bigint("link_id", { mode: "number" })
      .notNull()
      .references(() => links.id, { onDelete: "cascade" }),
    clickedAt: timestamp("clicked_at", { withTimezone: true }).notNull().defaultNow(),
    device: text("device").notNull().default("unknown"),
    referrer: text("referrer"),
    // Salted SHA-256 hash of visitor IP (PRD Section 4.1)
    ipHash: text("ip_hash").notNull(),
  },
  (t) => [
    index("link_clicks_link_clicked_idx").on(t.linkId, t.clickedAt.desc()),
    index("link_clicks_clicked_at_idx").on(t.clickedAt),
    check(
      "link_clicks_device_chk",
      sql`${t.device} in ('mobile', 'desktop', 'tablet', 'bot', 'unknown')`,
    ),
  ],
).enableRLS();

/**
 * Compact daily aggregated click statistics preserved after raw `link_clicks` rows
 * are pruned at 12 months (PRD Section 13).
 */
export const linkDailyStats = pgTable(
  "link_daily_stats",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    linkId: bigint("link_id", { mode: "number" })
      .notNull()
      .references(() => links.id, { onDelete: "cascade" }),
    statDate: date("stat_date").notNull(),
    totalClicks: integer("total_clicks").notNull().default(0),
    uniqueVisitors: integer("unique_visitors").notNull().default(0),
    deviceBreakdown: jsonb("device_breakdown")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    referrerBreakdown: jsonb("referrer_breakdown")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("link_daily_stats_link_date_uidx").on(t.linkId, t.statDate),
    check("link_daily_stats_total_nonneg_chk", sql`${t.totalClicks} >= 0`),
    check("link_daily_stats_unique_nonneg_chk", sql`${t.uniqueVisitors} >= 0`),
  ],
).enableRLS();

// =============================================================================
// 5. Inventory Catalog & Multi-Item Loans
// =============================================================================

/**
 * Equipment catalog managed from the Admin Panel (PRD Section 4.5).
 */
export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    description: text("description"),
    // Optional storage box/shelf label (migrated from legacy Google Sheets tabs e.g. Box 1/2/3)
    storageLocation: text("storage_location"),
    stockTotal: integer("stock_total").notNull().default(1),
    // Path inside the public `inventory-catalog` Storage bucket
    photoPath: text("photo_path"),
    condition: itemConditionEnum("condition").notNull().default("baik"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("inventory_items_active_cat_name_idx").on(t.active, t.category, t.name),
    check("inventory_items_stock_nonneg_chk", sql`${t.stockTotal} >= 0`),
  ],
).enableRLS();

/**
 * Loan header linked 1-to-1 to an `INV-*` ticket.
 * Overbooking prevention checks active overlapping date ranges while holding
 * `SELECT ... FOR UPDATE` row locks on the requested `inventory_items`.
 * "Terlambat" (overdue) is computed dynamically (`status = 'borrowed' AND due_date < CURRENT_DATE`).
 */
export const loans = pgTable(
  "loans",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    ticketId: bigint("ticket_id", { mode: "number" })
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    // Nullable after automated 6-month anonymization (PRD Section 13)
    borrowerName: text("borrower_name"),
    borrowerContact: text("borrower_contact"),
    department: text("department"),
    purpose: text("purpose").notNull(),
    borrowDate: date("borrow_date").notNull(),
    dueDate: date("due_date").notNull(),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    // Object path in the PRIVATE `inventory-proofs` bucket; deleted after 3 months (PRD Section 13)
    returnPhotoPath: text("return_photo_path"),
    returnPhotoDeletedAt: timestamp("return_photo_deleted_at", { withTimezone: true }),
    note: text("note"),
    returnConditionNote: text("return_condition_note"),
    status: loanStatusEnum("status").notNull().default("borrowed"),
    // Prevents duplicate overdue Telegram reminders on the same day
    lastOverdueRemindedAt: timestamp("last_overdue_reminded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("loans_ticket_id_uidx").on(t.ticketId),
    // Fast overlap check for active/pending loans during booking
    index("loans_active_date_range_idx")
      .on(t.borrowDate, t.dueDate)
      .where(sql`${t.status} in ('borrowed', 'pending_approval')`),
    // Fast daily overdue reminder cron and admin dashboard overdue counter
    index("loans_overdue_idx")
      .on(t.dueDate)
      .where(sql`${t.status} = 'borrowed'`),
    // Fast daily 3-month return photo retention cleanup
    index("loans_photo_retention_idx")
      .on(t.returnedAt)
      .where(sql`${t.returnPhotoPath} is not null and ${t.returnPhotoDeletedAt} is null`),
    check("loans_due_after_borrow_chk", sql`${t.dueDate} >= ${t.borrowDate}`),
  ],
).enableRLS();

/**
 * Multi-item quantities belonging to a single loan.
 */
export const loanItems = pgTable(
  "loan_items",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    loanId: bigint("loan_id", { mode: "number" })
      .notNull()
      .references(() => loans.id, { onDelete: "cascade" }),
    // RESTRICT prevents deleting catalog items that still appear in loan history
    itemId: bigint("item_id", { mode: "number" })
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    qty: integer("qty").notNull(),
  },
  (t) => [
    uniqueIndex("loan_items_loan_item_uidx").on(t.loanId, t.itemId),
    index("loan_items_item_id_idx").on(t.itemId),
    check("loan_items_qty_pos_chk", sql`${t.qty} > 0`),
  ],
).enableRLS();

// =============================================================================
// 6. Lightweight Postgres Rate Limiting (Zero Extra Vendor Account)
// =============================================================================

/**
 * Serverless-safe rate-limit counters stored in Postgres so E-BIO does not need
 * to manage an additional Redis/Upstash account. Expired rows are purged by the daily cron.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(1),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("rate_limits_reset_at_idx").on(t.resetAt),
    check("rate_limits_count_pos_chk", sql`${t.count} >= 0`),
  ],
).enableRLS();

// Export inferred row types for convenience
export type AdminRow = typeof admins.$inferSelect;
export type SettingRow = typeof settings.$inferSelect;
export type TicketRow = typeof tickets.$inferSelect;
export type TicketEventRow = typeof ticketEvents.$inferSelect;
export type TelegramNotificationRow = typeof telegramNotifications.$inferSelect;
export type LinkRow = typeof links.$inferSelect;
export type LinkClickRow = typeof linkClicks.$inferSelect;
export type LinkDailyStatRow = typeof linkDailyStats.$inferSelect;
export type InventoryItemRow = typeof inventoryItems.$inferSelect;
export type LoanRow = typeof loans.$inferSelect;
export type LoanItemRow = typeof loanItems.$inferSelect;
