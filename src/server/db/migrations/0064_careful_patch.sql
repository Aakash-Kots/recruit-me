CREATE TYPE "public"."role_assessment_status" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
ALTER TYPE "public"."copilot_action_kind" ADD VALUE 'set_role_assessment_status';--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "role_assessment_version" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "title" text NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "body" text NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "stack_tags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "template_repository_full_name" text;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "status" "role_assessment_status" DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "first_issued_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_open_role_assessment_candidate_idx" ON "assessment" USING btree ("candidate_profile_id","role_assessment_id") WHERE status not in ('completed', 'declined', 'expired', 'cancelled');--> statement-breakpoint
CREATE INDEX "role_assessment_role_status_idx" ON "role_assessment" USING btree ("role_id","status");--> statement-breakpoint
CREATE INDEX "role_assessment_org_status_idx" ON "role_assessment" USING btree ("organization_id","status");