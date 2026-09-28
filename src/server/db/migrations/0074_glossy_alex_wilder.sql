ALTER TYPE "public"."assessment_recording_end_reason" ADD VALUE 'upload_window_closed';--> statement-breakpoint
CREATE TABLE "assessment_recording_coverage" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"kind" "assessment_recording_kind" NOT NULL,
	"window_started_at" timestamp NOT NULL,
	"window_ended_at" timestamp NOT NULL,
	"covered_ms" integer NOT NULL,
	"coverage_ratio" real NOT NULL,
	"gaps" jsonb NOT NULL,
	"finalized_at" timestamp NOT NULL,
	"footage_deleted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_recording_coverage" ADD CONSTRAINT "assessment_recording_coverage_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_recording_coverage_kind_idx" ON "assessment_recording_coverage" USING btree ("assessment_id","kind");