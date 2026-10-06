ALTER TABLE "assessment_activity_metrics" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assessment_agent_message" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assessment_ai_collaboration_digest" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assessment_code_edit" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assessment_session_event" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assessment_worktree" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "candidate_agent_credential" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "assessment_activity_metrics" CASCADE;--> statement-breakpoint
DROP TABLE "assessment_agent_message" CASCADE;--> statement-breakpoint
DROP TABLE "assessment_agent_session" CASCADE;--> statement-breakpoint
DROP TABLE "assessment_ai_collaboration_digest" CASCADE;--> statement-breakpoint
DROP TABLE "assessment_code_edit" CASCADE;--> statement-breakpoint
DROP TABLE "assessment_session_event" CASCADE;--> statement-breakpoint
DROP TABLE "assessment_worktree" CASCADE;--> statement-breakpoint
DROP TABLE "candidate_agent_credential" CASCADE;--> statement-breakpoint
ALTER TABLE "capture_annotation" DROP CONSTRAINT "capture_annotation_run_record_check";--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "environment" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "environment" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."assessment_environment";--> statement-breakpoint
CREATE TYPE "public"."assessment_environment" AS ENUM('local', 'own_harness');--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "environment" SET DATA TYPE "public"."assessment_environment" USING "environment"::"public"."assessment_environment";--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "environment" SET DATA TYPE "public"."assessment_environment" USING "environment"::"public"."assessment_environment";--> statement-breakpoint
ALTER TABLE "assessment_sandbox" ALTER COLUMN "termination_reason" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."sandbox_termination_reason";--> statement-breakpoint
CREATE TYPE "public"."sandbox_termination_reason" AS ENUM('provider_gone', 'follow_up_closed');--> statement-breakpoint
ALTER TABLE "assessment_sandbox" ALTER COLUMN "termination_reason" SET DATA TYPE "public"."sandbox_termination_reason" USING "termination_reason"::"public"."sandbox_termination_reason";--> statement-breakpoint
DROP INDEX "assessment_sandbox_live_idx";--> statement-breakpoint
ALTER TABLE "capture_annotation" ALTER COLUMN "session_record_id" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_sandbox_live_idx" ON "assessment_sandbox" USING btree ("assessment_id") WHERE status in ('creating', 'running', 'paused');--> statement-breakpoint
ALTER TABLE "assessment_recording_coverage" DROP COLUMN "unrecorded_prompt_count";--> statement-breakpoint
ALTER TABLE "assessment_recording_coverage" DROP COLUMN "unrecorded_edit_count";--> statement-breakpoint
ALTER TABLE "assessment_sandbox" DROP COLUMN "purpose";--> statement-breakpoint
DROP TYPE "public"."agent_credential_status";--> statement-breakpoint
DROP TYPE "public"."agent_message_role";--> statement-breakpoint
DROP TYPE "public"."agent_session_status";--> statement-breakpoint
DROP TYPE "public"."ai_collaboration_digest_scope";--> statement-breakpoint
DROP TYPE "public"."assessment_session_event_kind";--> statement-breakpoint
DROP TYPE "public"."code_edit_origin";--> statement-breakpoint
DROP TYPE "public"."code_edit_status";--> statement-breakpoint
DROP TYPE "public"."sandbox_purpose";--> statement-breakpoint
DROP TYPE "public"."session_event_source";--> statement-breakpoint
DROP TYPE "public"."worktree_status";