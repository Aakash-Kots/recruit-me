CREATE TYPE "public"."assessment_collection_reason" AS ENUM('submitted', 'time_expired');--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "collection_reason" "assessment_collection_reason";--> statement-breakpoint
ALTER TABLE "assessment_commit" ADD COLUMN "after_deadline" boolean DEFAULT false NOT NULL;