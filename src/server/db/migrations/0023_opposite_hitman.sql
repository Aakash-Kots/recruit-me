CREATE TYPE "public"."assessment_environment" AS ENUM('local', 'workbench');--> statement-breakpoint
CREATE TYPE "public"."sandbox_provider" AS ENUM('e2b');--> statement-breakpoint
CREATE TYPE "public"."sandbox_termination_reason" AS ENUM('assessment_frozen', 'assessment_closed', 'provider_gone');--> statement-breakpoint
CREATE TYPE "public"."workbench_sandbox_status" AS ENUM('creating', 'running', 'paused', 'terminated', 'failed');--> statement-breakpoint
CREATE TABLE "assessment_sandbox" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"provider" "sandbox_provider" NOT NULL,
	"provider_sandbox_id" text,
	"status" "workbench_sandbox_status" DEFAULT 'creating' NOT NULL,
	"daemon_url" text,
	"daemon_token_hash" text,
	"daemon_version" text,
	"last_active_at" timestamp DEFAULT now() NOT NULL,
	"paused_at" timestamp,
	"terminated_at" timestamp,
	"termination_reason" "sandbox_termination_reason",
	"failure_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "environment" "assessment_environment" DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_brief" ADD COLUMN "environment" "assessment_environment" DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_sandbox" ADD CONSTRAINT "assessment_sandbox_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_sandbox_live_idx" ON "assessment_sandbox" USING btree ("assessment_id") WHERE status in ('creating', 'running', 'paused');--> statement-breakpoint
CREATE INDEX "assessment_sandbox_status_active_idx" ON "assessment_sandbox" USING btree ("status","last_active_at");