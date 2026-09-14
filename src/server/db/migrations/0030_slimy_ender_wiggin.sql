CREATE TYPE "public"."reasoning_snapshot_status" AS ENUM('pending', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."reasoning_snapshot_trigger" AS ENUM('scheduled', 'final');--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'workbench_reasoning_graph';--> statement-breakpoint
CREATE TABLE "assessment_reasoning_snapshot" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"previous_snapshot_id" text,
	"trigger" "reasoning_snapshot_trigger" NOT NULL,
	"status" "reasoning_snapshot_status" DEFAULT 'pending' NOT NULL,
	"is_final" boolean DEFAULT false NOT NULL,
	"graph" jsonb NOT NULL,
	"narrative" text DEFAULT '' NOT NULL,
	"open_threads" jsonb NOT NULL,
	"through_event_received_at" timestamp,
	"session_watermarks" jsonb NOT NULL,
	"covered_commit_shas" text[] NOT NULL,
	"counted_commit_count" integer DEFAULT 0 NOT NULL,
	"metrics_snapshot" jsonb,
	"prompt_version" integer NOT NULL,
	"model_id" text,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"added_node_count" integer DEFAULT 0 NOT NULL,
	"dropped_node_count" integer DEFAULT 0 NOT NULL,
	"dropped_ref_count" integer DEFAULT 0 NOT NULL,
	"carried_over_remainder" boolean DEFAULT false NOT NULL,
	"error" text,
	"claimed_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_reasoning_snapshot" ADD CONSTRAINT "assessment_reasoning_snapshot_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_reasoning_snapshot" ADD CONSTRAINT "assessment_reasoning_snapshot_previous_snapshot_id_assessment_reasoning_snapshot_id_fk" FOREIGN KEY ("previous_snapshot_id") REFERENCES "public"."assessment_reasoning_snapshot"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_reasoning_snapshot_sequence_idx" ON "assessment_reasoning_snapshot" USING btree ("assessment_id","sequence");--> statement-breakpoint
CREATE INDEX "assessment_reasoning_snapshot_assessment_status_idx" ON "assessment_reasoning_snapshot" USING btree ("assessment_id","status");