ALTER TYPE "public"."assessment_status" ADD VALUE 'ready' BEFORE 'in_progress';--> statement-breakpoint
ALTER TABLE "assessment_eval_run" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "assessment_eval_run" CASCADE;--> statement-breakpoint
ALTER TABLE "llm_usage" ALTER COLUMN "stage" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."llm_call_stage";--> statement-breakpoint
CREATE TYPE "public"."llm_call_stage" AS ENUM('resume_parse', 'resume_skill_classification', 'claim_extraction', 'commit_summary', 'claim_adjudication', 'query_understanding', 'chunk_embedding', 'query_embedding', 'candidate_rerank', 'claim_rerank', 'resume_analysis', 'model_bakeoff', 'workbench_prompt_score', 'workbench_reasoning_graph', 'recruiter_assessment_chat', 'claim_triage', 'copilot');--> statement-breakpoint
ALTER TABLE "llm_usage" ALTER COLUMN "stage" SET DATA TYPE "public"."llm_call_stage" USING "stage"::"public"."llm_call_stage";--> statement-breakpoint
DROP INDEX "assessment_open_brief_candidate_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_open_brief_candidate_idx" ON "assessment" USING btree ("candidate_profile_id","brief_id") WHERE status not in ('completed', 'declined', 'expired', 'cancelled') and invited_at >= timestamp '2026-09-15 00:00:00';--> statement-breakpoint
ALTER TABLE "assessment" DROP COLUMN "evals";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "enabled_evals";--> statement-breakpoint
DROP TYPE "public"."assessment_eval";--> statement-breakpoint
DROP TYPE "public"."assessment_eval_run_status";