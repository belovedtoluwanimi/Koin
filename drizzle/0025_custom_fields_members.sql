CREATE TABLE "custom_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"label" text NOT NULL,
	"type" text NOT NULL,
	"options" text[] DEFAULT '{}'::text[] NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "membership_prefix" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "membership_auto" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "membership_next" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "membership_number" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "custom" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "custom_fields" ADD CONSTRAINT "custom_fields_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "custom_fields_org_idx" ON "custom_fields" USING btree ("organization_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "people_org_membership_number_uq" ON "people" USING btree ("organization_id","membership_number") WHERE "people"."membership_number" is not null;--> statement-breakpoint
ALTER TABLE "custom_fields" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "custom_fields" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "custom_fields" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());--> statement-breakpoint
-- The next free membership number for a church: prefix + at least 4 digits. Skips numbers already
-- taken (e.g. typed in by hand). The settings row is locked while counting, so two at once can't clash.
CREATE OR REPLACE FUNCTION koin_next_member_number(org uuid) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE
  n integer;
  pre text;
  candidate text;
BEGIN
  LOOP
    UPDATE organization_settings SET membership_next = membership_next + 1
      WHERE organization_id = org
      RETURNING membership_next - 1, membership_prefix INTO n, pre;
    IF n IS NULL THEN RETURN NULL; END IF;
    candidate := pre || lpad(n::text, 4, '0');
    IF NOT EXISTS (SELECT 1 FROM people WHERE organization_id = org AND membership_number = candidate) THEN
      RETURN candidate;
    END IF;
  END LOOP;
END
$fn$;--> statement-breakpoint
-- Someone becoming a member (added as one, or their status changing to member) gets the next
-- number, if the church has automatic numbering on and they don't have one yet.
CREATE OR REPLACE FUNCTION koin_people_member_number() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW.status = 'member' AND NEW.membership_number IS NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'member')
     AND EXISTS (SELECT 1 FROM organization_settings s WHERE s.organization_id = NEW.organization_id AND s.membership_auto) THEN
    NEW.membership_number := koin_next_member_number(NEW.organization_id);
  END IF;
  RETURN NEW;
END
$fn$;--> statement-breakpoint
CREATE TRIGGER people_member_number BEFORE INSERT OR UPDATE OF status ON people FOR EACH ROW EXECUTE FUNCTION koin_people_member_number();
--> statement-breakpoint
-- Numbers every current member without a number, longest-standing first (joined date, then when added).
CREATE OR REPLACE FUNCTION koin_number_members(org uuid) RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE
  r record;
  done integer := 0;
BEGIN
  FOR r IN
    SELECT id FROM people
    WHERE organization_id = org AND deleted_at IS NULL AND status = 'member' AND membership_number IS NULL
    ORDER BY joined_at ASC NULLS LAST, created_at ASC, id
  LOOP
    UPDATE people SET membership_number = koin_next_member_number(org) WHERE id = r.id;
    done := done + 1;
  END LOOP;
  RETURN done;
END
$fn$;
