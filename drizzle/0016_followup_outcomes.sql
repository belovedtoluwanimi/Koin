CREATE TYPE "public"."task_outcome" AS ENUM('reached', 'messaged', 'visited', 'call_back', 'not_interested', 'no_answer', 'voicemail', 'wrong_number');--> statement-breakpoint
ALTER TABLE "follow_up_stages" ADD COLUMN "script" text;--> statement-breakpoint
ALTER TABLE "follow_up_tasks" ADD COLUMN "result" "task_outcome";--> statement-breakpoint
ALTER TABLE "follow_up_tasks" ADD COLUMN "escalated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "escalate_after_hours" integer DEFAULT 48 NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "phone_flagged_at" timestamp with time zone;