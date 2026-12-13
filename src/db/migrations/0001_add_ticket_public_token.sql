ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "public_token" text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tickets_public_token_uidx" ON "tickets" USING btree ("public_token");--> statement-breakpoint
ALTER TABLE "tickets" DROP CONSTRAINT IF EXISTS "tickets_public_token_format_chk";--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_public_token_format_chk" CHECK ("public_token" ~ '^[abcdefghjkmnpqrstuvwxyz23456789]{8}$');
