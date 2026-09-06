CREATE TYPE "public"."candidate_profile_origin" AS ENUM('self_registered', 'imported');--> statement-breakpoint
ALTER TABLE "candidate_profile" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate_profile" ADD COLUMN "origin" "candidate_profile_origin" DEFAULT 'self_registered' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate_profile" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "candidate_profile" ADD COLUMN "avatar_url" text;--> statement-breakpoint
CREATE UNIQUE INDEX "github_account_user_database_id_idx" ON "github_account" USING btree ("github_user_database_id");