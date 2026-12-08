CREATE TABLE "serve_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"date" date NOT NULL,
	"position_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"token" text NOT NULL,
	"reply" text,
	"responded_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"assigned_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "serve_blockouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "serve_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"name" text NOT NULL,
	"needed" integer DEFAULT 1 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "serve_team_members" (
	"organization_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "serve_team_members_team_id_person_id_pk" PRIMARY KEY("team_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "serve_teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"leader_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_plan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"date" date NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"title" text NOT NULL,
	"minutes" integer,
	"leader" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "serve_assignments" ADD CONSTRAINT "serve_assignments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_assignments" ADD CONSTRAINT "serve_assignments_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_assignments" ADD CONSTRAINT "serve_assignments_position_id_serve_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."serve_positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_assignments" ADD CONSTRAINT "serve_assignments_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_assignments" ADD CONSTRAINT "serve_assignments_assigned_by_id_users_id_fk" FOREIGN KEY ("assigned_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_blockouts" ADD CONSTRAINT "serve_blockouts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_blockouts" ADD CONSTRAINT "serve_blockouts_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_positions" ADD CONSTRAINT "serve_positions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_positions" ADD CONSTRAINT "serve_positions_team_id_serve_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."serve_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_team_members" ADD CONSTRAINT "serve_team_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_team_members" ADD CONSTRAINT "serve_team_members_team_id_serve_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."serve_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_team_members" ADD CONSTRAINT "serve_team_members_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_teams" ADD CONSTRAINT "serve_teams_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serve_teams" ADD CONSTRAINT "serve_teams_leader_id_users_id_fk" FOREIGN KEY ("leader_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_plan_items" ADD CONSTRAINT "service_plan_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_plan_items" ADD CONSTRAINT "service_plan_items_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "serve_assignments_token_uq" ON "serve_assignments" USING btree ("token");--> statement-breakpoint
CREATE UNIQUE INDEX "serve_assignments_slot_person_uq" ON "serve_assignments" USING btree ("service_id","date","position_id","person_id");--> statement-breakpoint
CREATE INDEX "serve_assignments_org_date_idx" ON "serve_assignments" USING btree ("organization_id","date");--> statement-breakpoint
CREATE INDEX "serve_assignments_person_idx" ON "serve_assignments" USING btree ("person_id","date");--> statement-breakpoint
CREATE INDEX "serve_blockouts_person_idx" ON "serve_blockouts" USING btree ("person_id","starts_on");--> statement-breakpoint
CREATE INDEX "serve_positions_team_idx" ON "serve_positions" USING btree ("team_id","position");--> statement-breakpoint
CREATE INDEX "serve_team_members_person_idx" ON "serve_team_members" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "serve_teams_org_name_uq" ON "serve_teams" USING btree ("organization_id","name");--> statement-breakpoint
CREATE INDEX "service_plan_items_service_date_idx" ON "service_plan_items" USING btree ("service_id","date","position");--> statement-breakpoint
ALTER TABLE "serve_teams" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "serve_teams" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "serve_teams" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "serve_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "serve_positions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "serve_positions" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "serve_team_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "serve_team_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "serve_team_members" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "serve_blockouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "serve_blockouts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "serve_blockouts" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "serve_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "serve_assignments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "serve_assignments" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "service_plan_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "service_plan_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "service_plan_items" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
INSERT INTO "permissions" ("key", "module", "label", "description", "sensitive") VALUES ('serving.view', 'serving', 'View rotas', 'See serving teams, rotas and orders of service. Team leaders can schedule their own team.', false), ('serving.manage', 'serving', 'Manage rotas', 'Set up teams and positions, schedule anyone and plan the order of service.', false) ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("organization_id", "role_id", "permission_key") SELECT r.organization_id, r.id, k FROM "roles" r CROSS JOIN (VALUES ('serving.view'), ('serving.manage')) v(k) WHERE r.system_key = 'pastor' ON CONFLICT DO NOTHING;
