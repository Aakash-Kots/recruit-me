ALTER TABLE "assessment_repository" ADD COLUMN "capture_settings_sha" text;--> statement-breakpoint
ALTER TABLE "assessment_repository" ADD COLUMN "capture_settings_version" integer;--> statement-breakpoint
ALTER TABLE "assessment_repository" ADD COLUMN "capture_config_modified_at" timestamp;--> statement-breakpoint
ALTER TABLE "assessment_repository" ADD COLUMN "capture_config_modified_sha" text;