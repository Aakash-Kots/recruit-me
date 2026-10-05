CREATE TYPE "public"."capture_annotation_run_status" AS ENUM('running', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."session_record_status" AS ENUM('building', 'ready', 'failed');--> statement-breakpoint
ALTER TYPE "public"."capture_annotation_kind" ADD VALUE 'prompt_intent';--> statement-breakpoint
ALTER TYPE "public"."capture_annotation_producer" ADD VALUE 'model';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'agent_lines_kept';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'agent_lines_rewritten';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'agent_lines_reverted';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'agent_lines_unknown';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'recording_coverage_ratio';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'unrecorded_prompt_count';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'unrecorded_edit_count';--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'capture_annotation';--> statement-breakpoint
CREATE TABLE "capture_annotation_run" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"session_record_id" text NOT NULL,
	"kind" "capture_annotation_kind" NOT NULL,
	"version" integer NOT NULL,
	"status" "capture_annotation_run_status" NOT NULL,
	"model_id" text,
	"item_count" integer DEFAULT 0 NOT NULL,
	"unclear_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	CONSTRAINT "capture_annotation_run_record_kind_version_unique" UNIQUE("session_record_id","kind","version")
);
--> statement-breakpoint
CREATE TABLE "session_record" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"head_sha" text NOT NULL,
	"version" integer NOT NULL,
	"projector_version" integer NOT NULL,
	"status" "session_record_status" NOT NULL,
	"cutoff_at" timestamp NOT NULL,
	"record" jsonb,
	"part_counts" jsonb,
	"byte_size" integer,
	"built_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "session_record_scope_head_version_unique" UNIQUE("scope_id","head_sha","version","projector_version")
);
--> statement-breakpoint
ALTER TABLE "capture_annotation" DROP CONSTRAINT "capture_annotation_rule_unique";--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD COLUMN "session_record_id" text;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD COLUMN "run_id" text;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD COLUMN "quote" text;--> statement-breakpoint
ALTER TABLE "capture_annotation_run" ADD CONSTRAINT "capture_annotation_run_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_annotation_run" ADD CONSTRAINT "capture_annotation_run_session_record_id_session_record_id_fk" FOREIGN KEY ("session_record_id") REFERENCES "public"."session_record"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_record" ADD CONSTRAINT "session_record_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_session_record_id_session_record_id_fk" FOREIGN KEY ("session_record_id") REFERENCES "public"."session_record"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_run_id_capture_annotation_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."capture_annotation_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_model_unique" UNIQUE NULLS NOT DISTINCT("run_id","subject_key");--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_rule_unique" UNIQUE NULLS NOT DISTINCT("scope_id","session_record_id","kind","metric_name","version","subject_key");--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_run_id_check" CHECK (("capture_annotation"."run_id" is not null) = ("capture_annotation"."producer" <> 'rule'));--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_run_record_check" CHECK ("capture_annotation"."run_id" is null or "capture_annotation"."session_record_id" is not null);