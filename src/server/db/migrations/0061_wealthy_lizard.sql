ALTER TABLE "role_brief" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "role_brief" CASCADE;--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP CONSTRAINT "assessment_brief_timed_time_limit_check";--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "role_assessment_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "expected_hours";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "deadline_days";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "environment";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "format";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "time_limit_minutes";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "start_window_hours";--> statement-breakpoint
ALTER TABLE "assessment_brief" DROP COLUMN "enabled_evals";