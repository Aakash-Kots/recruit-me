CREATE TYPE "public"."assessment_format" AS ENUM('take_home', 'timed');--> statement-breakpoint
ALTER TABLE "assessment" DROP CONSTRAINT "assessment_open_due_at_check";--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "format" "assessment_format" DEFAULT 'take_home' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "time_limit_minutes" integer;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "start_window_hours" integer;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "start_by" timestamp;--> statement-breakpoint
ALTER TABLE "assessment_brief" ADD COLUMN "format" "assessment_format" DEFAULT 'take_home' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_brief" ADD COLUMN "time_limit_minutes" integer;--> statement-breakpoint
ALTER TABLE "assessment_brief" ADD COLUMN "start_window_hours" integer;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_timed_time_limit_check" CHECK ("assessment"."format" <> 'timed' or "assessment"."time_limit_minutes" is not null);--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_timed_start_by_check" CHECK ("assessment"."format" <> 'timed' or "assessment"."accepted_at" is null or "assessment"."start_by" is not null);--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_open_due_at_check" CHECK (("assessment"."status" <> 'in_progress' or "assessment"."due_at" is not null) and ("assessment"."status" <> 'accepted' or "assessment"."format" = 'timed' or "assessment"."due_at" is not null));--> statement-breakpoint
ALTER TABLE "assessment_brief" ADD CONSTRAINT "assessment_brief_timed_time_limit_check" CHECK ("assessment_brief"."format" <> 'timed' or "assessment_brief"."time_limit_minutes" is not null);