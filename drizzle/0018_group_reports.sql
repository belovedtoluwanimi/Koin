CREATE TABLE "group_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"meeting_date" date NOT NULL,
	"met" boolean DEFAULT true NOT NULL,
	"present" integer DEFAULT 0 NOT NULL,
	"visitors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"testimonies" text,
	"prayer_points" text,
	"offering_minor" bigint,
	"offering_confirmed_at" timestamp with time zone,
	"offering_confirmed_by_id" uuid,
	"notes" text,
	"needs_attention" text,
	"submitted_by_id" uuid,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "group_reports" ADD CONSTRAINT "group_reports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_reports" ADD CONSTRAINT "group_reports_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_reports" ADD CONSTRAINT "group_reports_offering_confirmed_by_id_users_id_fk" FOREIGN KEY ("offering_confirmed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_reports" ADD CONSTRAINT "group_reports_submitted_by_id_users_id_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "group_reports_group_date_uq" ON "group_reports" USING btree ("group_id","meeting_date");--> statement-breakpoint
CREATE INDEX "group_reports_org_date_idx" ON "group_reports" USING btree ("organization_id","meeting_date");--> statement-breakpoint
ALTER TABLE "group_reports" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "group_reports" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "group_reports" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
