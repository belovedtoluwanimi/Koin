ALTER TABLE "organizations" ADD COLUMN "deletion_scheduled_for" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "deletion_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "deletion_requested_by_id" uuid;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "deletion_reason" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "deletion_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_deletion_requested_by_id_users_id_fk" FOREIGN KEY ("deletion_requested_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;