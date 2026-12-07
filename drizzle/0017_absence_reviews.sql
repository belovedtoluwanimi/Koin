CREATE TYPE "public"."absence_review_status" AS ENUM('open', 'reached_out', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TABLE "absence_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"last_seen" date NOT NULL,
	"status" "absence_review_status" DEFAULT 'open' NOT NULL,
	"assigned_to_id" uuid,
	"assigned_because" text,
	"outcome" text,
	"message_id" uuid,
	"resolved_by_id" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "absence_reviews" ADD CONSTRAINT "absence_reviews_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absence_reviews" ADD CONSTRAINT "absence_reviews_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absence_reviews" ADD CONSTRAINT "absence_reviews_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absence_reviews" ADD CONSTRAINT "absence_reviews_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absence_reviews" ADD CONSTRAINT "absence_reviews_resolved_by_id_users_id_fk" FOREIGN KEY ("resolved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "absence_reviews_person_period_uq" ON "absence_reviews" USING btree ("organization_id","person_id","last_seen");--> statement-breakpoint
CREATE INDEX "absence_reviews_org_status_idx" ON "absence_reviews" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "absence_reviews_assignee_idx" ON "absence_reviews" USING btree ("assigned_to_id","status");--> statement-breakpoint
ALTER TABLE "absence_reviews" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "absence_reviews" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "absence_reviews" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
SELECT set_config('koin.bypass_rls', 'on', true);
--> statement-breakpoint
INSERT INTO "message_templates" ("organization_id", "key", "name", "category", "body")
SELECT o.id, 'missed_you', 'We''ve missed you', 'Care',
  'Hi {{first_name}}, we''ve missed you at {{church_name}} lately and wanted to say we''re thinking of you. How are you doing? If there''s anything we can pray about or help with, just reply.'
FROM "organizations" o
ON CONFLICT ("organization_id", "key") DO NOTHING;
