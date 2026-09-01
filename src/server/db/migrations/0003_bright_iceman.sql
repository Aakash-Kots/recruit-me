CREATE TYPE "public"."resume_extraction_method" AS ENUM('programmatic', 'multimodal');--> statement-breakpoint
CREATE TYPE "public"."resume_parse_status" AS ENUM('pending', 'extracting', 'parsing', 'parsed', 'failed');--> statement-breakpoint
CREATE TABLE "resume" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"storage_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"extracted_text" text,
	"extraction_method" "resume_extraction_method",
	"extraction_diagnostics" jsonb,
	"parsed_payload" jsonb,
	"parse_status" "resume_parse_status" DEFAULT 'pending' NOT NULL,
	"parse_error" text,
	"parse_started_at" timestamp,
	"parsed_at" timestamp,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resume_education" (
	"id" text PRIMARY KEY NOT NULL,
	"resume_id" text NOT NULL,
	"institution" text NOT NULL,
	"credential" text,
	"field_of_study" text,
	"started_on" timestamp,
	"ended_on" timestamp
);
--> statement-breakpoint
CREATE TABLE "resume_experience" (
	"id" text PRIMARY KEY NOT NULL,
	"resume_id" text NOT NULL,
	"company_name" text NOT NULL,
	"title" text NOT NULL,
	"started_on" timestamp,
	"ended_on" timestamp,
	"is_current" boolean DEFAULT false NOT NULL,
	"description" text,
	"display_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resume_skill" (
	"id" text PRIMARY KEY NOT NULL,
	"resume_id" text NOT NULL,
	"name" text NOT NULL,
	"normalized_name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "resume" ADD CONSTRAINT "resume_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_education" ADD CONSTRAINT "resume_education_resume_id_resume_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resume"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_experience" ADD CONSTRAINT "resume_experience_resume_id_resume_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resume"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_skill" ADD CONSTRAINT "resume_skill_resume_id_resume_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resume"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resume_profile_active_idx" ON "resume" USING btree ("candidate_profile_id","is_active");--> statement-breakpoint
CREATE INDEX "resume_profile_created_at_idx" ON "resume" USING btree ("candidate_profile_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "resume_profile_single_active_idx" ON "resume" USING btree ("candidate_profile_id") WHERE is_active;--> statement-breakpoint
CREATE INDEX "resume_education_resume_idx" ON "resume_education" USING btree ("resume_id");--> statement-breakpoint
CREATE INDEX "resume_experience_resume_idx" ON "resume_experience" USING btree ("resume_id");--> statement-breakpoint
CREATE INDEX "resume_skill_resume_idx" ON "resume_skill" USING btree ("resume_id");