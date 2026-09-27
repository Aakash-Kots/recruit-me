ALTER TABLE "assessment_brief" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "assessment_brief" CASCADE;--> statement-breakpoint
ALTER TABLE "assessment" DROP CONSTRAINT "assessment_brief_id_assessment_brief_id_fk";
--> statement-breakpoint
ALTER TABLE "role_assessment" DROP CONSTRAINT "role_assessment_brief_id_assessment_brief_id_fk";
--> statement-breakpoint
ALTER TABLE "copilot_action" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."copilot_action_kind";--> statement-breakpoint
CREATE TYPE "public"."copilot_action_kind" AS ENUM('set_lead_status', 'add_lead_note', 'create_role', 'shortlist_candidate', 'issue_assessment', 'update_role', 'cancel_assessment', 'complete_assessment', 'add_role_assessment', 'remove_role_assessment', 'update_role_assessment', 'set_role_assessment_status');--> statement-breakpoint
ALTER TABLE "copilot_action" ALTER COLUMN "kind" SET DATA TYPE "public"."copilot_action_kind" USING "kind"::"public"."copilot_action_kind";--> statement-breakpoint
DROP INDEX "assessment_open_brief_candidate_idx";--> statement-breakpoint
DROP INDEX "role_assessment_role_brief_idx";--> statement-breakpoint
DROP INDEX "role_assessment_brief_idx";--> statement-breakpoint
ALTER TABLE "assessment" DROP COLUMN "brief_id";--> statement-breakpoint
ALTER TABLE "assessment" DROP COLUMN "brief_version";--> statement-breakpoint
ALTER TABLE "role_assessment" DROP COLUMN "brief_id";--> statement-breakpoint
ALTER TABLE "role_assessment" DROP COLUMN "archived_at";--> statement-breakpoint
DROP TYPE "public"."assessment_brief_status";