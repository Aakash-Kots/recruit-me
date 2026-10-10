ALTER TABLE "assessment_eval_run" ADD COLUMN "coverage" jsonb;--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ADD COLUMN "narrative_prompt_version" integer;--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ADD COLUMN "recording_prompt_version" integer;--> statement-breakpoint
ALTER TABLE "assessment_eval_run_attempt" ADD COLUMN "coverage" jsonb;--> statement-breakpoint
ALTER TABLE "assessment_eval_run_attempt" ADD COLUMN "narrative_prompt_version" integer;--> statement-breakpoint
ALTER TABLE "assessment_eval_run_attempt" ADD COLUMN "recording_prompt_version" integer;