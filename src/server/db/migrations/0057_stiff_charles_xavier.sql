DROP TABLE "call" CASCADE;--> statement-breakpoint
DROP TABLE "call_participant" CASCADE;--> statement-breakpoint
DROP TABLE "organization_call_link" CASCADE;--> statement-breakpoint
ALTER TABLE "role_stage" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."role_stage_kind";--> statement-breakpoint
CREATE TYPE "public"."role_stage_kind" AS ENUM('sourced', 'screening', 'assessment', 'offer', 'custom');--> statement-breakpoint
ALTER TABLE "role_stage" ALTER COLUMN "kind" SET DATA TYPE "public"."role_stage_kind" USING "kind"::"public"."role_stage_kind";--> statement-breakpoint
ALTER TABLE "webhook_delivery" ALTER COLUMN "provider" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."webhook_provider";--> statement-breakpoint
CREATE TYPE "public"."webhook_provider" AS ENUM('github');--> statement-breakpoint
ALTER TABLE "webhook_delivery" ALTER COLUMN "provider" SET DATA TYPE "public"."webhook_provider" USING "provider"::"public"."webhook_provider";--> statement-breakpoint
DROP TYPE "public"."call_kind";--> statement-breakpoint
DROP TYPE "public"."call_link_kind";--> statement-breakpoint
DROP TYPE "public"."call_status";