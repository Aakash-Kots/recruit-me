ALTER TABLE "profile_claim" DROP CONSTRAINT "profile_claim_resume_experience_id_resume_experience_id_fk";
--> statement-breakpoint
DROP INDEX "profile_claim_resume_idx";--> statement-breakpoint
ALTER TABLE "profile_claim" ADD COLUMN "content_hash" text NOT NULL;--> statement-breakpoint
ALTER TABLE "profile_claim" ADD COLUMN "extraction_run_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "profile_claim" ADD CONSTRAINT "profile_claim_resume_experience_id_resume_experience_id_fk" FOREIGN KEY ("resume_experience_id") REFERENCES "public"."resume_experience"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "profile_claim_content_idx" ON "profile_claim" USING btree ("candidate_profile_id","content_hash");