ALTER TABLE "organization_settings" ADD COLUMN "require_two_factor" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "idle_timeout_minutes" integer;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "two_factor_pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "totp_secret" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "totp_enabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "totp_last_step" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "backup_codes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "known_devices" jsonb DEFAULT '[]'::jsonb NOT NULL;