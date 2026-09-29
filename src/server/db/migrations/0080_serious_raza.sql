CREATE TYPE "public"."ai_key_provider" AS ENUM('anthropic', 'openai', 'openrouter', 'gemini');--> statement-breakpoint
CREATE TABLE "organization_ai_key" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"provider" "ai_key_provider" NOT NULL,
	"encrypted_key" text NOT NULL,
	"key_hint" text NOT NULL,
	"created_by_user_id" text,
	"last_verified_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "ai_key_providers" "ai_key_provider"[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "ai_budget_usd" integer;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "ai_spent_nano_usd" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "ai_key_providers" "ai_key_provider"[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "ai_budget_usd" integer;--> statement-breakpoint
ALTER TABLE "organization_ai_key" ADD CONSTRAINT "organization_ai_key_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_ai_key" ADD CONSTRAINT "organization_ai_key_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "organization_ai_key_org_provider_idx" ON "organization_ai_key" USING btree ("organization_id","provider");--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_ai_budget_check" CHECK (cardinality("role_assessment"."ai_key_providers") = 0 or "role_assessment"."ai_budget_usd" is not null);