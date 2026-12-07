ALTER TABLE "messages" ADD COLUMN "delivery_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "scheduled_jobs" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "scheduled_jobs" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_dedupe_idx" ON "scheduled_jobs" USING btree ("organization_id","dedupe_key") WHERE "scheduled_jobs"."dedupe_key" is not null;