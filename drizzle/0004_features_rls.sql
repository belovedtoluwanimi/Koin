-- Tenant isolation for the Sunday services, households, events, giving and
-- broadcast tables (same policy as drizzle/0001_rls.sql).
ALTER TABLE "services" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "services" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "services" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "service_occurrences" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "service_occurrences" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "service_occurrences" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "households" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "households" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "households" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "household_members" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "household_members" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "household_members" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "events" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "event_registrations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "event_registrations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "event_registrations" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "funds" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "funds" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "funds" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "donations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "donations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "donations" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
ALTER TABLE "broadcasts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "broadcasts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "broadcasts" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
--> statement-breakpoint
-- Existing churches: register the new permissions (the full catalog is re-synced
-- from src/lib/permissions.ts after migrations), grant them to the matching
-- built-in roles, and create the built-in Finance role. Runs with RLS bypassed
-- for this transaction only.
SELECT set_config('koin.bypass_rls', 'on', true);
--> statement-breakpoint
INSERT INTO "permissions" ("key", "module", "label", "description", "sensitive") VALUES
  ('attendance.view', 'attendance', 'View attendance', 'See Sunday services, headcounts and attendance trends.', false),
  ('attendance.record', 'attendance', 'Take attendance', 'Run roll-call, record headcounts and set up services.', false),
  ('events.view', 'events', 'View events', 'See events and who has registered.', false),
  ('events.manage', 'events', 'Manage events', 'Create and edit events, manage registrations and check-in.', false),
  ('giving.view', 'giving', 'View giving', 'See donations, fund totals and personal giving history.', true),
  ('giving.manage', 'giving', 'Record giving', 'Record gifts and offerings, manage funds and export giving.', true)
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("organization_id", "role_id", "permission_key")
SELECT r.organization_id, r.id, p.key
FROM "roles" r
JOIN (VALUES
  ('pastor', 'attendance.view'), ('pastor', 'attendance.record'), ('pastor', 'events.view'), ('pastor', 'events.manage'),
  ('followup_leader', 'attendance.view'), ('followup_leader', 'attendance.record'), ('followup_leader', 'events.view')
) AS p(role_key, key) ON p.role_key = r.system_key
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "roles" ("organization_id", "name", "description", "system_key", "is_owner")
SELECT o.id, 'Finance', 'Records tithes, offerings and gifts and keeps giving records accurate.', 'finance', false
FROM "organizations" o
WHERE NOT EXISTS (SELECT 1 FROM "roles" r WHERE r.organization_id = o.id AND r.system_key = 'finance')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("organization_id", "role_id", "permission_key")
SELECT r.organization_id, r.id, p.key
FROM "roles" r
CROSS JOIN (VALUES ('people.view'), ('giving.view'), ('giving.manage')) AS p(key)
WHERE r.system_key = 'finance'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Default funds for existing churches (new churches get them on creation).
INSERT INTO "funds" ("organization_id", "name", "position")
SELECT o.id, f.name, f.position
FROM "organizations" o
CROSS JOIN (VALUES ('Tithe', 0), ('Offering', 1), ('Building', 2), ('Welfare', 3), ('Missions', 4)) AS f(name, position)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Default Sunday services for existing churches.
INSERT INTO "services" ("organization_id", "name", "weekday", "time")
SELECT o.id, 'Sunday Service', 0, '09:00'
FROM "organizations" o
WHERE NOT EXISTS (SELECT 1 FROM "services" s WHERE s.organization_id = o.id);
--> statement-breakpoint
SELECT set_config('koin.bypass_rls', 'off', true);
