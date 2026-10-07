ALTER TYPE "public"."assessment_eval" RENAME VALUE 'ai_collaboration' TO 'steering';--> statement-breakpoint
UPDATE "role_assessment" SET "enabled_evals" = array_remove("enabled_evals", 'engineering_process');--> statement-breakpoint
UPDATE "assessment" SET "evals" = array_remove("evals", 'engineering_process');--> statement-breakpoint
DELETE FROM "assessment_eval_run" WHERE "eval" = 'engineering_process';--> statement-breakpoint
ALTER TABLE "assessment_eval_run" DROP CONSTRAINT "assessment_eval_run_code_profile_check";--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" SET DATA TYPE text[];--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" SET DATA TYPE text[];--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ALTER COLUMN "eval" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."assessment_eval";--> statement-breakpoint
CREATE TYPE "public"."assessment_eval" AS ENUM('code', 'steering');--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" SET DATA TYPE "public"."assessment_eval"[] USING "enabled_evals"::"public"."assessment_eval"[];--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" SET DATA TYPE "public"."assessment_eval"[] USING "evals"::"public"."assessment_eval"[];--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ALTER COLUMN "eval" SET DATA TYPE "public"."assessment_eval" USING "eval"::"public"."assessment_eval";--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" SET DEFAULT enum_range(null::assessment_eval);--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" SET DEFAULT enum_range(null::assessment_eval);--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ADD CONSTRAINT "assessment_eval_run_code_profile_check" CHECK (("assessment_eval_run"."eval" = 'code' or "assessment_eval_run"."code_task_type" is null) and (("assessment_eval_run"."code_task_type" is null) = ("assessment_eval_run"."profile_version" is null)));--> statement-breakpoint
CREATE TABLE "assessment_eval_run_attempt" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"attempt" integer NOT NULL,
	"status" "assessment_eval_run_status" NOT NULL,
	"level" integer,
	"summary" text,
	"dimensions" jsonb,
	"strengths" jsonb,
	"concerns" jsonb,
	"criteria" jsonb,
	"prompt_version" integer,
	"code_task_type" "code_task_type",
	"profile_version" integer,
	"model_id" text,
	"provider_slug" text,
	"cost_nano_usd" bigint DEFAULT 0 NOT NULL,
	"was_truncated" boolean DEFAULT false NOT NULL,
	"unreviewed_paths" text[] DEFAULT '{}' NOT NULL,
	"error" text,
	"started_at" timestamp,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_eval_run_attempt" ADD CONSTRAINT "assessment_eval_run_attempt_run_id_assessment_eval_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."assessment_eval_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_eval_run_attempt_run_attempt_uq" ON "assessment_eval_run_attempt" USING btree ("run_id","attempt");
