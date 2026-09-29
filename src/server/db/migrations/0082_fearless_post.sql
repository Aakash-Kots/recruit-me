CREATE TYPE "public"."recording_observation_scope" AS ENUM('window', 'timeline');--> statement-breakpoint
ALTER TYPE "public"."assessment_eval" ADD VALUE 'observed_workflow';--> statement-breakpoint
CREATE TABLE "assessment_recording_observation" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"attempt" integer NOT NULL,
	"assessment_id" text NOT NULL,
	"scope" "recording_observation_scope" NOT NULL,
	"window_key" text,
	"window_ordinal" integer,
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp NOT NULL,
	"prompt_version" integer NOT NULL,
	"model_id" text,
	"provider_slug" text,
	"observation" jsonb NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "evals" SET DEFAULT '{"code_quality","ai_collaboration","engineering_process","runnability","observed_workflow"}';--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "enabled_evals" SET DEFAULT '{"code_quality","ai_collaboration","engineering_process","runnability","observed_workflow"}';--> statement-breakpoint
ALTER TABLE "assessment_recording_observation" ADD CONSTRAINT "assessment_recording_observation_run_id_assessment_eval_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."assessment_eval_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_recording_observation" ADD CONSTRAINT "assessment_recording_observation_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_recording_observation_window_uq" ON "assessment_recording_observation" USING btree ("run_id","attempt","window_key") WHERE scope = 'window';--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_recording_observation_timeline_uq" ON "assessment_recording_observation" USING btree ("run_id","attempt") WHERE scope = 'timeline';--> statement-breakpoint
CREATE INDEX "assessment_recording_observation_assessment_idx" ON "assessment_recording_observation" USING btree ("assessment_id");