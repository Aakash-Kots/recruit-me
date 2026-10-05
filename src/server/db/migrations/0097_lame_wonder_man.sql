ALTER TABLE "assessment" ADD COLUMN "success_criteria" jsonb;--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ADD COLUMN "criteria" jsonb;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "success_criteria" jsonb DEFAULT '[]'::jsonb NOT NULL;