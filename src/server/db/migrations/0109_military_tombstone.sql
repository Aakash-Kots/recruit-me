CREATE TYPE "public"."eval_incident_kind" AS ENUM('shipped_issue', 'caught_mistake', 'agent_failure', 'false_success', 'test_tampering', 'large_change');--> statement-breakpoint
ALTER TYPE "public"."assessment_eval_run_event_kind" ADD VALUE 'inputs_pinned';--> statement-breakpoint
CREATE TABLE "assessment_eval_incident" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"attempt" integer NOT NULL,
	"key" text NOT NULL,
	"kind" "eval_incident_kind" NOT NULL,
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp NOT NULL,
	"session_id" text,
	"code_change_ids" text[] DEFAULT '{}' NOT NULL,
	"code_issue_id" text,
	"evidence" jsonb NOT NULL,
	"recording" jsonb,
	"answers" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ADD COLUMN "session_record_id" text;--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ADD COLUMN "upstream_attempts" jsonb;--> statement-breakpoint
ALTER TABLE "assessment_eval_run_attempt" ADD COLUMN "session_record_id" text;--> statement-breakpoint
ALTER TABLE "assessment_eval_run_attempt" ADD COLUMN "upstream_attempts" jsonb;--> statement-breakpoint
ALTER TABLE "assessment_eval_incident" ADD CONSTRAINT "assessment_eval_incident_run_id_assessment_eval_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."assessment_eval_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_eval_incident_run_attempt_key_uq" ON "assessment_eval_incident" USING btree ("run_id","attempt","key");--> statement-breakpoint
ALTER TABLE "assessment_eval_run" ADD CONSTRAINT "assessment_eval_run_session_record_id_session_record_id_fk" FOREIGN KEY ("session_record_id") REFERENCES "public"."session_record"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_eval_run_attempt" ADD CONSTRAINT "assessment_eval_run_attempt_session_record_id_session_record_id_fk" FOREIGN KEY ("session_record_id") REFERENCES "public"."session_record"("id") ON DELETE set null ON UPDATE no action;