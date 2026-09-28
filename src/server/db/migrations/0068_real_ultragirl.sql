ALTER TABLE "assessment" ADD COLUMN "follow_up_questions" jsonb;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "follow_up_window_hours" integer;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "follow_up_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "follow_up_window_hours" integer DEFAULT 72 NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "follow_up_questions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_follow_up_pinned_check" CHECK (("assessment"."follow_up_questions" is null) = ("assessment"."follow_up_window_hours" is null));