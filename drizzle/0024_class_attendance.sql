ALTER TABLE "attendance" ADD COLUMN "session_id" uuid;--> statement-breakpoint
ALTER TABLE "discipleship_sessions" ADD COLUMN "reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_session_id_discipleship_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."discipleship_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_session_person_uq" ON "attendance" USING btree ("session_id","person_id");