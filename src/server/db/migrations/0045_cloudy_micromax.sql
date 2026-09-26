DROP TABLE "copilot_action" CASCADE;--> statement-breakpoint
ALTER TABLE "lead" ALTER COLUMN "source" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."lead_source";--> statement-breakpoint
CREATE TYPE "public"."lead_source" AS ENUM('search', 'manual');--> statement-breakpoint
ALTER TABLE "lead" ALTER COLUMN "source" SET DATA TYPE "public"."lead_source" USING "source"::"public"."lead_source";--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "submission_head_sha" text;--> statement-breakpoint
ALTER TABLE "assessment" DROP COLUMN "submission_pull_request_number";--> statement-breakpoint
DROP TYPE "public"."copilot_action_kind";--> statement-breakpoint
DROP TYPE "public"."copilot_action_status";