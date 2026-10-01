ALTER TYPE "public"."assessment_eval" RENAME VALUE 'code_quality' TO 'code';--> statement-breakpoint
UPDATE "role_assessment" SET "enabled_evals" = array_remove(array_remove("enabled_evals", 'runnability'), 'observed_workflow');--> statement-breakpoint
UPDATE "assessment" SET "evals" = array_remove(array_remove("evals", 'runnability'), 'observed_workflow');--> statement-breakpoint
DELETE FROM "assessment_eval_run" WHERE "eval" IN ('runnability', 'observed_workflow');--> statement-breakpoint
DROP TABLE "assessment_recording_observation" CASCADE;--> statement-breakpoint
DROP TYPE "public"."recording_observation_scope";--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" SET DATA TYPE text[];--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" SET DATA TYPE text[];--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ALTER COLUMN "eval" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."assessment_eval";--> statement-breakpoint
CREATE TYPE "public"."assessment_eval" AS ENUM('code', 'ai_collaboration', 'engineering_process');--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" SET DATA TYPE "public"."assessment_eval"[] USING "enabled_evals"::"public"."assessment_eval"[];--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" SET DATA TYPE "public"."assessment_eval"[] USING "evals"::"public"."assessment_eval"[];--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ALTER COLUMN "eval" SET DATA TYPE "public"."assessment_eval" USING "eval"::"public"."assessment_eval";--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" SET DEFAULT enum_range(null::assessment_eval);--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" SET DEFAULT enum_range(null::assessment_eval);
