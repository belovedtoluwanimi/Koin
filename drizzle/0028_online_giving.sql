ALTER TYPE "public"."donation_method" ADD VALUE 'online';--> statement-breakpoint
ALTER TYPE "public"."integration_provider" ADD VALUE 'paystack';--> statement-breakpoint
CREATE TABLE "online_gifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"fund_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" text DEFAULT 'NGN' NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"person_id" uuid,
	"donation_id" uuid,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "online_gifts" ADD CONSTRAINT "online_gifts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_gifts" ADD CONSTRAINT "online_gifts_fund_id_funds_id_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."funds"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_gifts" ADD CONSTRAINT "online_gifts_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_gifts" ADD CONSTRAINT "online_gifts_donation_id_donations_id_fk" FOREIGN KEY ("donation_id") REFERENCES "public"."donations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "online_gifts_reference_uq" ON "online_gifts" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "online_gifts_org_idx" ON "online_gifts" USING btree ("organization_id","created_at");--> statement-breakpoint
ALTER TABLE "online_gifts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "online_gifts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "online_gifts" USING (koin_rls_bypass() OR organization_id = koin_current_org()) WITH CHECK (koin_rls_bypass() OR organization_id = koin_current_org());
