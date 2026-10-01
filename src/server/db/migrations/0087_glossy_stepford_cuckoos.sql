ALTER TABLE "assessment_prompt" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "assessment_prompt" CASCADE;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" RENAME TO "assessment_activity_metrics";--> statement-breakpoint
ALTER TABLE "assessment_activity_metrics" DROP CONSTRAINT "assessment_workbench_metrics_assessment_id_unique";--> statement-breakpoint
ALTER TABLE "assessment_activity_metrics" DROP CONSTRAINT "assessment_workbench_metrics_assessment_id_assessment_id_fk";
--> statement-breakpoint
ALTER TABLE "assessment_activity_metrics" ADD CONSTRAINT "assessment_activity_metrics_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_activity_metrics" DROP COLUMN "prompt_quality_mean";--> statement-breakpoint
ALTER TABLE "assessment_activity_metrics" ADD CONSTRAINT "assessment_activity_metrics_assessment_id_unique" UNIQUE("assessment_id");--> statement-breakpoint
DROP TYPE "public"."prompt_score_status";