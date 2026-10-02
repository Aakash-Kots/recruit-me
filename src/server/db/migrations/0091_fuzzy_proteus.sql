ALTER TABLE "assessment_recording_coverage" ADD COLUMN "unrecorded_prompt_count" integer;--> statement-breakpoint
ALTER TABLE "assessment_recording_coverage" ADD COLUMN "unrecorded_edit_count" integer;--> statement-breakpoint
ALTER TABLE "role_assessment" DROP COLUMN "screen_recording_required";