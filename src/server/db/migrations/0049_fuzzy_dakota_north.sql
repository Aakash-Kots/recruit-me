CREATE TYPE "public"."assessment_eval" AS ENUM('code_quality', 'ai_collaboration', 'engineering_process', 'runnability');--> statement-breakpoint
CREATE TYPE "public"."assessment_eval_run_status" AS ENUM('pending', 'running', 'completed', 'citation_failed', 'failed', 'skipped', 'not_assessable');--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'assessment_eval';--> statement-breakpoint
CREATE TABLE "assessment_eval_run" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"eval" "assessment_eval" NOT NULL,
	"head_sha" text NOT NULL,
	"base_sha" text,
	"status" "assessment_eval_run_status" NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"prompt_version" integer,
	"model_id" text,
	"provider_slug" text,
	"level" integer,
	"summary" text,
	"dimensions" jsonb,
	"strengths" jsonb,
	"concerns" jsonb,
	"was_truncated" boolean DEFAULT false NOT NULL,
	"unreviewed_paths" text[] DEFAULT '{}' NOT NULL,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"started_at" timestamp,
	"completed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "assessment" DROP CONSTRAINT "assessment_timed_time_limit_check";--> statement-breakpoint
ALTER TABLE "assessment" DROP CONSTRAINT "assessment_timed_start_by_check";--> statement-breakpoint
ALTER TABLE "assessment" DROP CONSTRAINT "assessment_open_due_at_check";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP CONSTRAINT "assessment_brief_timed_time_limit_check";--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "evals" "assessment_eval"[] DEFAULT '{"code_quality","ai_collaboration","engineering_process","runnability"}' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_brief" ADD COLUMN "enabled_evals" "assessment_eval"[] DEFAULT '{"code_quality","ai_collaboration","engineering_process","runnability"}' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ADD CONSTRAINT "assessment_eval_run_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_eval_run_assessment_eval_head_uq" ON "assessment_eval_run" USING btree ("assessment_id","eval","head_sha");--> statement-breakpoint
CREATE INDEX "assessment_eval_run_assessment_idx" ON "assessment_eval_run" USING btree ("assessment_id");--> statement-breakpoint
CREATE INDEX "assessment_eval_run_eval_status_idx" ON "assessment_eval_run" USING btree ("eval","status");--> statement-breakpoint
ALTER TABLE "assessment" DROP COLUMN "format";--> statement-breakpoint
ALTER TABLE "assessment" DROP COLUMN "time_limit_minutes";--> statement-breakpoint
ALTER TABLE "assessment" DROP COLUMN "start_window_hours";--> statement-breakpoint
ALTER TABLE "assessment" DROP COLUMN "start_by";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "format";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "time_limit_minutes";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "start_window_hours";--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_open_due_at_check" CHECK ("assessment"."status" not in ('accepted', 'in_progress') or "assessment"."due_at" is not null);--> statement-breakpoint
DROP TYPE "public"."assessment_format";