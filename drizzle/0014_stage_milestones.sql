CREATE TYPE "public"."stage_milestone" AS ENUM('contacted', 'returned', 'connected');--> statement-breakpoint
ALTER TABLE "follow_up_stages" ADD COLUMN "milestone" "stage_milestone";--> statement-breakpoint
CREATE UNIQUE INDEX "follow_up_stages_milestone_uq" ON "follow_up_stages" USING btree ("organization_id","milestone") WHERE "follow_up_stages"."milestone" is not null;--> statement-breakpoint
SELECT set_config('koin.bypass_rls', 'on', true);--> statement-breakpoint
-- Each church's stages keep their meaning: first by the default stage names, then (for renamed stages) by the default positions.
UPDATE "follow_up_stages" SET "milestone" = 'contacted' WHERE "id" IN (SELECT DISTINCT ON ("organization_id") "id" FROM "follow_up_stages" WHERE lower(trim("name")) = 'contacted' AND NOT "is_final" ORDER BY "organization_id", "position");--> statement-breakpoint
UPDATE "follow_up_stages" SET "milestone" = 'returned' WHERE "id" IN (SELECT DISTINCT ON ("organization_id") "id" FROM "follow_up_stages" WHERE lower(trim("name")) = 'returned' AND NOT "is_final" ORDER BY "organization_id", "position");--> statement-breakpoint
UPDATE "follow_up_stages" SET "milestone" = 'connected' WHERE "id" IN (SELECT DISTINCT ON ("organization_id") "id" FROM "follow_up_stages" WHERE lower(trim("name")) = 'connected' AND NOT "is_final" ORDER BY "organization_id", "position");--> statement-breakpoint
UPDATE "follow_up_stages" s SET "milestone" = 'contacted' WHERE s."position" = 2 AND s."milestone" IS NULL AND NOT s."is_final"
  AND NOT EXISTS (SELECT 1 FROM "follow_up_stages" o WHERE o."organization_id" = s."organization_id" AND o."milestone" = 'contacted');--> statement-breakpoint
UPDATE "follow_up_stages" s SET "milestone" = 'returned' WHERE s."position" = 4 AND s."milestone" IS NULL AND NOT s."is_final"
  AND NOT EXISTS (SELECT 1 FROM "follow_up_stages" o WHERE o."organization_id" = s."organization_id" AND o."milestone" = 'returned');--> statement-breakpoint
UPDATE "follow_up_stages" s SET "milestone" = 'connected' WHERE s."position" = 5 AND s."milestone" IS NULL AND NOT s."is_final"
  AND NOT EXISTS (SELECT 1 FROM "follow_up_stages" o WHERE o."organization_id" = s."organization_id" AND o."milestone" = 'connected');
