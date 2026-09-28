CREATE TYPE "public"."sandbox_purpose" AS ENUM('work', 'follow_up');--> statement-breakpoint
ALTER TYPE "public"."sandbox_termination_reason" ADD VALUE 'follow_up_closed';--> statement-breakpoint
DROP INDEX "assessment_sandbox_live_idx";--> statement-breakpoint
ALTER TABLE "assessment_sandbox" ADD COLUMN "purpose" "sandbox_purpose" DEFAULT 'work' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_sandbox_live_idx" ON "assessment_sandbox" USING btree ("assessment_id","purpose") WHERE status in ('creating', 'running', 'paused');