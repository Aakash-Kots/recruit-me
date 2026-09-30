CREATE TYPE "public"."assessment_eval_run_event_kind" AS ENUM('claimed', 'capacity_waiting', 'sandbox_started', 'scope_listed', 'turn_started', 'model_step', 'tool_call', 'model_retry', 'step_cap_reached', 'answer_checked', 'answer_accepted', 'finished');--> statement-breakpoint
CREATE TYPE "public"."assessment_eval_run_event_source" AS ENUM('server', 'runner');--> statement-breakpoint
CREATE TABLE "assessment_eval_run_event" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"attempt" integer NOT NULL,
	"source" "assessment_eval_run_event_source" NOT NULL,
	"kind" "assessment_eval_run_event_kind" NOT NULL,
	"dedupe_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"occurred_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_eval_run_event" ADD CONSTRAINT "assessment_eval_run_event_run_id_assessment_eval_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."assessment_eval_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_eval_run_event_dedupe_uq" ON "assessment_eval_run_event" USING btree ("run_id","attempt","dedupe_key");--> statement-breakpoint
CREATE INDEX "assessment_eval_run_event_run_occurred_idx" ON "assessment_eval_run_event" USING btree ("run_id","attempt","occurred_at");