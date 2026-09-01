CREATE TYPE "public"."claim_type" AS ENUM('technology', 'role_seniority', 'ownership', 'scale', 'outcome', 'domain');--> statement-breakpoint
CREATE TYPE "public"."claim_verifiability" AS ENUM('verifiable', 'partially_verifiable', 'not_verifiable');--> statement-breakpoint
CREATE TABLE "profile_claim" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"resume_id" text NOT NULL,
	"resume_experience_id" text,
	"claim_type" "claim_type" NOT NULL,
	"verifiability" "claim_verifiability" NOT NULL,
	"statement" text NOT NULL,
	"subject" text NOT NULL,
	"normalized_subject" text NOT NULL,
	"asserted_from" timestamp,
	"asserted_until" timestamp,
	"is_current" boolean DEFAULT false NOT NULL,
	"source_quote" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "resume" ADD COLUMN "claims_extracted_at" timestamp;--> statement-breakpoint
ALTER TABLE "resume" ADD COLUMN "claims_extract_error" text;--> statement-breakpoint
ALTER TABLE "profile_claim" ADD CONSTRAINT "profile_claim_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_claim" ADD CONSTRAINT "profile_claim_resume_id_resume_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resume"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_claim" ADD CONSTRAINT "profile_claim_resume_experience_id_resume_experience_id_fk" FOREIGN KEY ("resume_experience_id") REFERENCES "public"."resume_experience"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "profile_claim_candidate_idx" ON "profile_claim" USING btree ("candidate_profile_id");--> statement-breakpoint
CREATE INDEX "profile_claim_normalized_subject_idx" ON "profile_claim" USING btree ("normalized_subject");--> statement-breakpoint
CREATE INDEX "profile_claim_resume_idx" ON "profile_claim" USING btree ("resume_id");