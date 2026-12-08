ALTER TABLE "files" ALTER COLUMN "data" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "storage_key" text;--> statement-breakpoint
-- Every file is somewhere: still in the database, or in file storage.
ALTER TABLE "files" ADD CONSTRAINT "files_has_content" CHECK ("data" IS NOT NULL OR "storage_key" IS NOT NULL);
