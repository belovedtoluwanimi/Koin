ALTER TABLE "service_occurrences" ADD COLUMN "checkin_token" text;--> statement-breakpoint
ALTER TABLE "service_occurrences" ADD COLUMN "checkin_until" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "service_occurrences_checkin_token_uq" ON "service_occurrences" USING btree ("checkin_token");