ALTER TYPE "public"."event_registration_status" ADD VALUE 'waitlisted';--> statement-breakpoint
ALTER TYPE "public"."event_registration_status" ADD VALUE 'pending_payment';--> statement-breakpoint
ALTER TABLE "event_registrations" ADD COLUMN "ticket_code" text;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD COLUMN "hold_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD COLUMN "payment_reference" text;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD COLUMN "amount_paid_minor" integer;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "price_minor" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "currency" text DEFAULT 'NGN' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "waitlist" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "event_registrations_ticket_uq" ON "event_registrations" USING btree ("organization_id","ticket_code");--> statement-breakpoint
CREATE UNIQUE INDEX "event_registrations_payment_uq" ON "event_registrations" USING btree ("payment_reference");--> statement-breakpoint
-- Every existing registration gets a ticket code (new ones get one when they're made).
SELECT set_config('koin.bypass_rls', 'on', true);--> statement-breakpoint
UPDATE "event_registrations" SET "ticket_code" = upper(substr(md5(random()::text || "id"::text), 1, 8)) WHERE "ticket_code" IS NULL;--> statement-breakpoint
SELECT set_config('koin.bypass_rls', 'off', true);
