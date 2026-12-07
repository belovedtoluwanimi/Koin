ALTER TYPE "public"."automation_trigger" ADD VALUE 'faith_decision';--> statement-breakpoint
ALTER TYPE "public"."automation_trigger" ADD VALUE 'became_member';--> statement-breakpoint
ALTER TYPE "public"."automation_trigger" ADD VALUE 'absence_review_opened';--> statement-breakpoint
ALTER TYPE "public"."automation_trigger" ADD VALUE 'birthday';--> statement-breakpoint
ALTER TYPE "public"."automation_trigger" ADD VALUE 'discipleship_step_completed';--> statement-breakpoint
ALTER TYPE "public"."automation_trigger" ADD VALUE 'discipleship_stalled';--> statement-breakpoint
CREATE TABLE "automation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"trigger" "automation_trigger" NOT NULL,
	"event_key" text NOT NULL,
	"person_id" uuid,
	"subject" jsonb NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"log" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "conditions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "starter_key" text;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "automation_runs_event_uq" ON "automation_runs" USING btree ("automation_id","event_key");--> statement-breakpoint
CREATE INDEX "automation_runs_org_created_idx" ON "automation_runs" USING btree ("organization_id","created_at");--> statement-breakpoint
ALTER TABLE "automation_runs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "automation_runs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "automation_runs" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
SELECT set_config('koin.bypass_rls', 'on', true);
--> statement-breakpoint
-- The new permission, and everyone who could edit automations before keeps that access.
INSERT INTO "permissions" ("key", "module", "label", "description", "sensitive")
VALUES ('automations.manage', 'admin', 'Automations', 'Create, switch on and retry automations that message, assign and notify.', false)
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("organization_id", "role_id", "permission_key")
SELECT rp."organization_id", rp."role_id", 'automations.manage' FROM "role_permissions" rp WHERE rp."permission_key" = 'organization.manage'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- The existing new-visitor automation is the "welcome a visitor" starter.
UPDATE "automations" a SET "starter_key" = 'welcome_visitor'
WHERE a."trigger" = 'visitor_created' AND a."id" = (SELECT a2."id" FROM "automations" a2 WHERE a2."organization_id" = a."organization_id" AND a2."trigger" = 'visitor_created' ORDER BY a2."created_at" LIMIT 1);
