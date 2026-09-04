CREATE TYPE "public"."resume_revision_status" AS ENUM('draft', 'applied', 'discarded');--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'resume_analysis' BEFORE 'model_bakeoff';--> statement-breakpoint
CREATE TABLE "resume_revision" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"source_resume_id" text NOT NULL,
	"status" "resume_revision_status" DEFAULT 'draft' NOT NULL,
	"analysis" jsonb,
	"analyzed_at" timestamp,
	"draft_payload" jsonb,
	"draft_pdf_key" text,
	"applied_resume_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "resume_revision" ADD CONSTRAINT "resume_revision_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_revision" ADD CONSTRAINT "resume_revision_source_resume_id_resume_id_fk" FOREIGN KEY ("source_resume_id") REFERENCES "public"."resume"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resume_revision_candidate_idx" ON "resume_revision" USING btree ("candidate_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "resume_revision_single_draft_idx" ON "resume_revision" USING btree ("candidate_profile_id") WHERE status = 'draft';