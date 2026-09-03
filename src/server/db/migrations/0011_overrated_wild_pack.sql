CREATE TYPE "public"."claim_verdict_source" AS ENUM('model', 'rule');--> statement-breakpoint
ALTER TABLE "claim_evidence" ALTER COLUMN "model_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "claim_evidence" ADD COLUMN "verdict_source" "claim_verdict_source" DEFAULT 'model' NOT NULL;