ALTER TABLE "assessment" ADD COLUMN "screen_recording_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "recording_consent_version" integer;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "recording_consented_at" timestamp;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "screen_recording_required" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_screen_recording_timed_check" CHECK ("assessment"."format" = 'timed' or "assessment"."screen_recording_required" = false);--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_recording_consent_pinned_check" CHECK (("assessment"."recording_consent_version" is null) = ("assessment"."recording_consented_at" is null));