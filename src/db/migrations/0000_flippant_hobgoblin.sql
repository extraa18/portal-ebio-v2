CREATE TYPE "public"."admin_role" AS ENUM('admin', 'operator');--> statement-breakpoint
CREATE TYPE "public"."item_condition" AS ENUM('baik', 'rusak_ringan', 'perbaikan', 'tidak_layak');--> statement-breakpoint
CREATE TYPE "public"."loan_status" AS ENUM('pending_approval', 'borrowed', 'returned', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."notification_status" AS ENUM('pending', 'processing', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."service_type" AS ENUM('surat', 'desain', 'konsul', 'inventaris');--> statement-breakpoint
CREATE TYPE "public"."telegram_notification_type" AS ENUM('new_ticket', 'overdue_reminder', 'problem_report');--> statement-breakpoint
CREATE TYPE "public"."ticket_event_type" AS ENUM('created', 'status_changed', 'assigned', 'internal_note', 'retention_hold_toggled', 'anonymized', 'telegram_action');--> statement-breakpoint
CREATE TYPE "public"."ticket_status" AS ENUM('baru', 'diproses', 'selesai', 'ditolak', 'dibatalkan');--> statement-breakpoint
CREATE TABLE "admins" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admins_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" "admin_role" DEFAULT 'operator' NOT NULL,
	"telegram_user_id" bigint,
	"telegram_username" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admins_email_normalized_chk" CHECK ("admins"."email" = lower(trim("admins"."email")))
);
--> statement-breakpoint
ALTER TABLE "admins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "inventory_items" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "inventory_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"category" text NOT NULL,
	"description" text,
	"storage_location" text,
	"stock_total" integer DEFAULT 1 NOT NULL,
	"photo_path" text,
	"condition" "item_condition" DEFAULT 'baik' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_items_stock_nonneg_chk" CHECK ("inventory_items"."stock_total" >= 0)
);
--> statement-breakpoint
ALTER TABLE "inventory_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "link_clicks" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "link_clicks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"link_id" bigint NOT NULL,
	"clicked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"device" text DEFAULT 'unknown' NOT NULL,
	"referrer" text,
	"ip_hash" text NOT NULL,
	CONSTRAINT "link_clicks_device_chk" CHECK ("link_clicks"."device" in ('mobile', 'desktop', 'tablet', 'bot', 'unknown'))
);
--> statement-breakpoint
ALTER TABLE "link_clicks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "link_daily_stats" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "link_daily_stats_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"link_id" bigint NOT NULL,
	"stat_date" date NOT NULL,
	"total_clicks" integer DEFAULT 0 NOT NULL,
	"unique_visitors" integer DEFAULT 0 NOT NULL,
	"device_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"referrer_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_daily_stats_total_nonneg_chk" CHECK ("link_daily_stats"."total_clicks" >= 0),
	CONSTRAINT "link_daily_stats_unique_nonneg_chk" CHECK ("link_daily_stats"."unique_visitors" >= 0)
);
--> statement-breakpoint
ALTER TABLE "link_daily_stats" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "links" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "links_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"target_url" text NOT NULL,
	"title" text,
	"created_by_admin_id" bigint,
	"creator_ip_hash" text,
	"click_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "links_slug_format_chk" CHECK ("links"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "links_target_url_scheme_chk" CHECK ("links"."target_url" ~* '^https?://'),
	CONSTRAINT "links_click_count_nonneg_chk" CHECK ("links"."click_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "loan_items" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "loan_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"loan_id" bigint NOT NULL,
	"item_id" bigint NOT NULL,
	"qty" integer NOT NULL,
	CONSTRAINT "loan_items_qty_pos_chk" CHECK ("loan_items"."qty" > 0)
);
--> statement-breakpoint
ALTER TABLE "loan_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "loans" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "loans_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"ticket_id" bigint NOT NULL,
	"borrower_name" text,
	"borrower_contact" text,
	"department" text,
	"purpose" text NOT NULL,
	"borrow_date" date NOT NULL,
	"due_date" date NOT NULL,
	"returned_at" timestamp with time zone,
	"return_photo_path" text,
	"return_photo_deleted_at" timestamp with time zone,
	"note" text,
	"return_condition_note" text,
	"status" "loan_status" DEFAULT 'borrowed' NOT NULL,
	"last_overdue_reminded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loans_due_after_borrow_chk" CHECK ("loans"."due_date" >= "loans"."borrow_date")
);
--> statement-breakpoint
ALTER TABLE "loans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rate_limits_count_pos_chk" CHECK ("rate_limits"."count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "rate_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"description" text,
	"updated_by" bigint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "telegram_notifications" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "telegram_notifications_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"ticket_id" bigint,
	"notification_type" "telegram_notification_type" NOT NULL,
	"chat_id" text NOT NULL,
	"thread_id" integer,
	"message_id" bigint,
	"payload_html" text NOT NULL,
	"reply_markup" jsonb,
	"status" "notification_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"next_retry_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_notifications_attempts_nonneg_chk" CHECK ("telegram_notifications"."attempts" >= 0),
	CONSTRAINT "telegram_notifications_max_attempts_pos_chk" CHECK ("telegram_notifications"."max_attempts" > 0)
);
--> statement-breakpoint
ALTER TABLE "telegram_notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ticket_counters" (
	"service" "service_type" PRIMARY KEY NOT NULL,
	"prefix" text NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_counters_last_number_nonneg_chk" CHECK ("ticket_counters"."last_number" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ticket_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ticket_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ticket_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"ticket_id" bigint NOT NULL,
	"type" "ticket_event_type" NOT NULL,
	"from_status" "ticket_status",
	"to_status" "ticket_status",
	"actor_type" text DEFAULT 'system' NOT NULL,
	"actor_admin_id" bigint,
	"actor_name" text NOT NULL,
	"note" text,
	"is_public" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_events_actor_type_chk" CHECK ("ticket_events"."actor_type" in ('requester', 'admin', 'telegram_cp', 'system'))
);
--> statement-breakpoint
ALTER TABLE "ticket_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tickets_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"service" "service_type" NOT NULL,
	"status" "ticket_status" DEFAULT 'baru' NOT NULL,
	"title" text NOT NULL,
	"department" text,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"requester_name" text,
	"requester_contact" text,
	"assigned_to" bigint,
	"assigned_name" text,
	"due_date" date,
	"retain_permanently" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"contact_anonymized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tickets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "link_clicks" ADD CONSTRAINT "link_clicks_link_id_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_daily_stats" ADD CONSTRAINT "link_daily_stats_link_id_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_created_by_admin_id_admins_id_fk" FOREIGN KEY ("created_by_admin_id") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_items" ADD CONSTRAINT "loan_items_loan_id_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_items" ADD CONSTRAINT "loan_items_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_updated_by_admins_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_notifications" ADD CONSTRAINT "telegram_notifications_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_events" ADD CONSTRAINT "ticket_events_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_events" ADD CONSTRAINT "ticket_events_actor_admin_id_admins_id_fk" FOREIGN KEY ("actor_admin_id") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_assigned_to_admins_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "admins_email_lower_uidx" ON "admins" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "admins_telegram_user_id_uidx" ON "admins" USING btree ("telegram_user_id") WHERE "admins"."telegram_user_id" is not null;--> statement-breakpoint
CREATE INDEX "inventory_items_active_cat_name_idx" ON "inventory_items" USING btree ("active","category","name");--> statement-breakpoint
CREATE INDEX "link_clicks_link_clicked_idx" ON "link_clicks" USING btree ("link_id","clicked_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "link_clicks_clicked_at_idx" ON "link_clicks" USING btree ("clicked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "link_daily_stats_link_date_uidx" ON "link_daily_stats" USING btree ("link_id","stat_date");--> statement-breakpoint
CREATE UNIQUE INDEX "links_slug_uidx" ON "links" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "links_active_created_idx" ON "links" USING btree ("active","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "links_created_by_admin_idx" ON "links" USING btree ("created_by_admin_id");--> statement-breakpoint
CREATE UNIQUE INDEX "loan_items_loan_item_uidx" ON "loan_items" USING btree ("loan_id","item_id");--> statement-breakpoint
CREATE INDEX "loan_items_item_id_idx" ON "loan_items" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "loans_ticket_id_uidx" ON "loans" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "loans_active_date_range_idx" ON "loans" USING btree ("borrow_date","due_date") WHERE "loans"."status" in ('borrowed', 'pending_approval');--> statement-breakpoint
CREATE INDEX "loans_overdue_idx" ON "loans" USING btree ("due_date") WHERE "loans"."status" = 'borrowed';--> statement-breakpoint
CREATE INDEX "loans_photo_retention_idx" ON "loans" USING btree ("returned_at") WHERE "loans"."return_photo_path" is not null and "loans"."return_photo_deleted_at" is null;--> statement-breakpoint
CREATE INDEX "rate_limits_reset_at_idx" ON "rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "settings_updated_by_idx" ON "settings" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "telegram_notifications_ticket_id_idx" ON "telegram_notifications" USING btree ("ticket_id");--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_notifications_new_ticket_uidx" ON "telegram_notifications" USING btree ("ticket_id") WHERE "telegram_notifications"."notification_type" = 'new_ticket' and "telegram_notifications"."ticket_id" is not null;--> statement-breakpoint
CREATE INDEX "telegram_notifications_queue_idx" ON "telegram_notifications" USING btree ("next_retry_at") WHERE "telegram_notifications"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "telegram_notifications_chat_msg_idx" ON "telegram_notifications" USING btree ("chat_id","message_id") WHERE "telegram_notifications"."message_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_counters_prefix_uidx" ON "ticket_counters" USING btree ("prefix");--> statement-breakpoint
CREATE INDEX "ticket_events_ticket_created_idx" ON "ticket_events" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "ticket_events_actor_admin_idx" ON "ticket_events" USING btree ("actor_admin_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_code_uidx" ON "tickets" USING btree ("code");--> statement-breakpoint
CREATE INDEX "tickets_service_status_created_idx" ON "tickets" USING btree ("service","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "tickets_status_created_idx" ON "tickets" USING btree ("status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "tickets_department_idx" ON "tickets" USING btree ("department") WHERE "tickets"."department" is not null;--> statement-breakpoint
CREATE INDEX "tickets_assigned_to_idx" ON "tickets" USING btree ("assigned_to");--> statement-breakpoint
CREATE INDEX "tickets_due_date_idx" ON "tickets" USING btree ("due_date") WHERE "tickets"."due_date" is not null;--> statement-breakpoint
CREATE INDEX "tickets_retention_anonymize_idx" ON "tickets" USING btree ("completed_at") WHERE "tickets"."contact_anonymized_at" is null and "tickets"."retain_permanently" = false and "tickets"."completed_at" is not null;--> statement-breakpoint
CREATE INDEX "tickets_retention_purge_idx" ON "tickets" USING btree ("created_at") WHERE "tickets"."retain_permanently" = false;