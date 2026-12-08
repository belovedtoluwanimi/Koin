CREATE TABLE "care_appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"counsellor_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"mode" text DEFAULT 'in_person' NOT NULL,
	"location" text,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"reminder_sent_at" timestamp with time zone,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "care_appointments" ADD CONSTRAINT "care_appointments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_appointments" ADD CONSTRAINT "care_appointments_case_id_care_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."care_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_appointments" ADD CONSTRAINT "care_appointments_counsellor_id_users_id_fk" FOREIGN KEY ("counsellor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_appointments" ADD CONSTRAINT "care_appointments_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "care_appointments_case_idx" ON "care_appointments" USING btree ("case_id","starts_at");--> statement-breakpoint
CREATE INDEX "care_appointments_org_starts_idx" ON "care_appointments" USING btree ("organization_id","starts_at");--> statement-breakpoint
CREATE INDEX "care_appointments_counsellor_idx" ON "care_appointments" USING btree ("counsellor_id","starts_at");--> statement-breakpoint
ALTER TABLE "care_appointments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_appointments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "care_appointments" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
