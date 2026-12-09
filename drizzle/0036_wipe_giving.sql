-- Church money leaves KOIN for good: giving records, ticket payments and report offerings are erased.
SELECT set_config('koin.bypass_rls', 'on', true);--> statement-breakpoint
-- Tickets left waiting for payment (from when tickets could be sold) were never confirmed.
UPDATE "event_registrations" SET "status" = 'cancelled' WHERE "status" = 'pending_payment';--> statement-breakpoint
-- Churches' own Paystack keys for online giving (KOIN's own billing key is an environment variable, not stored here).
DELETE FROM "integrations" WHERE "provider" = 'paystack';--> statement-breakpoint
-- The giving permissions and the built-in Finance role.
DELETE FROM "role_permissions" WHERE "permission_key" IN ('giving.view', 'giving.manage');--> statement-breakpoint
DELETE FROM "permissions" WHERE "key" IN ('giving.view', 'giving.manage');--> statement-breakpoint
-- Finance roles nobody holds (or is invited to) go; any still in use become an ordinary role the church can change or delete.
DELETE FROM "roles" r WHERE r."system_key" = 'finance'
  AND NOT EXISTS (SELECT 1 FROM "organization_memberships" m WHERE m."role_id" = r."id")
  AND NOT EXISTS (SELECT 1 FROM "invitations" i WHERE i."role_id" = r."id");--> statement-breakpoint
UPDATE "roles" SET "system_key" = NULL WHERE "system_key" = 'finance';--> statement-breakpoint
SELECT set_config('koin.bypass_rls', 'off', true);--> statement-breakpoint
ALTER TABLE "donations" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "funds" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "online_gifts" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "donations" CASCADE;--> statement-breakpoint
DROP TABLE "funds" CASCADE;--> statement-breakpoint
DROP TABLE "online_gifts" CASCADE;--> statement-breakpoint
ALTER TABLE "group_reports" DROP CONSTRAINT "group_reports_offering_confirmed_by_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "event_registrations" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "event_registrations" ALTER COLUMN "status" SET DEFAULT 'registered'::text;--> statement-breakpoint
DROP TYPE "public"."event_registration_status";--> statement-breakpoint
CREATE TYPE "public"."event_registration_status" AS ENUM('registered', 'attended', 'cancelled', 'waitlisted');--> statement-breakpoint
ALTER TABLE "event_registrations" ALTER COLUMN "status" SET DEFAULT 'registered'::"public"."event_registration_status";--> statement-breakpoint
ALTER TABLE "event_registrations" ALTER COLUMN "status" SET DATA TYPE "public"."event_registration_status" USING "status"::"public"."event_registration_status";--> statement-breakpoint
DROP INDEX "event_registrations_payment_uq";--> statement-breakpoint
ALTER TABLE "event_registrations" DROP COLUMN "hold_until";--> statement-breakpoint
ALTER TABLE "event_registrations" DROP COLUMN "payment_reference";--> statement-breakpoint
ALTER TABLE "event_registrations" DROP COLUMN "amount_paid_minor";--> statement-breakpoint
ALTER TABLE "event_registrations" DROP COLUMN "paid_at";--> statement-breakpoint
ALTER TABLE "events" DROP COLUMN "price_minor";--> statement-breakpoint
ALTER TABLE "events" DROP COLUMN "currency";--> statement-breakpoint
ALTER TABLE "group_reports" DROP COLUMN "offering_minor";--> statement-breakpoint
ALTER TABLE "group_reports" DROP COLUMN "offering_confirmed_at";--> statement-breakpoint
ALTER TABLE "group_reports" DROP COLUMN "offering_confirmed_by_id";