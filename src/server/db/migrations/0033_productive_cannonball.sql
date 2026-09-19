ALTER TYPE "public"."assessment_environment" ADD VALUE 'own_harness';--> statement-breakpoint
ALTER TYPE "public"."session_event_source" ADD VALUE 'harness';--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ALTER COLUMN "active_ms" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ALTER COLUMN "active_ms" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ALTER COLUMN "idle_ms" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ALTER COLUMN "idle_ms" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ALTER COLUMN "diff_review_ms" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ALTER COLUMN "diff_review_ms" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ALTER COLUMN "diff_review_count" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ALTER COLUMN "diff_review_count" DROP NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_agent_session_provider_session_idx" ON "assessment_agent_session" USING btree ("assessment_id","provider_session_id") WHERE provider_session_id is not null;