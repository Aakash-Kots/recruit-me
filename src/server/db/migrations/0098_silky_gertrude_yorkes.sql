CREATE TYPE "public"."human_action_kind" AS ENUM('file_saved', 'terminal_command', 'diff_viewed', 'idle');--> statement-breakpoint
ALTER TYPE "public"."agent_span_kind" ADD VALUE 'assistant_message';--> statement-breakpoint
ALTER TYPE "public"."agent_span_kind" ADD VALUE 'api_error';--> statement-breakpoint
ALTER TYPE "public"."capture_capability" ADD VALUE 'token_usage';--> statement-breakpoint
ALTER TYPE "public"."capture_capability" ADD VALUE 'intermediate_text';--> statement-breakpoint
ALTER TYPE "public"."capture_capability" ADD VALUE 'saves';--> statement-breakpoint
ALTER TYPE "public"."capture_capability" ADD VALUE 'terminal';--> statement-breakpoint
ALTER TYPE "public"."capture_capability" ADD VALUE 'idle';--> statement-breakpoint
ALTER TYPE "public"."capture_capability" ADD VALUE 'diff_review';--> statement-breakpoint
ALTER TYPE "public"."capture_capability" ADD VALUE 'shell_diffs';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'transcript_user_prompt';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'transcript_tool_results';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'transcript_assistant';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'transcript_api_error';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'transcript_compaction';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'transcript_queued_command';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'editor_file_saved';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'editor_terminal_command';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'editor_idle_started';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'editor_idle_ended';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'editor_diff_file_viewed';--> statement-breakpoint
ALTER TYPE "public"."capture_event_kind" ADD VALUE 'editor_diff_panel_dwell';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'manual_save_count';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'terminal_command_count';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'active_ms';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'idle_ms';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'diff_review_ms';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'diff_review_count';--> statement-breakpoint
ALTER TYPE "public"."capture_metric_name" ADD VALUE 'review_after_turn_rate';--> statement-breakpoint
ALTER TYPE "public"."capture_source" ADD VALUE 'agent_transcript';--> statement-breakpoint
ALTER TYPE "public"."capture_source" ADD VALUE 'editor_extension';--> statement-breakpoint
ALTER TYPE "public"."code_change_attribution_basis" ADD VALUE 'editor_save';--> statement-breakpoint
CREATE TABLE "human_action" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"projector_version" integer NOT NULL,
	"kind" "human_action_kind" NOT NULL,
	"path" text,
	"command" text,
	"exit_code" integer,
	"verification_category" "verification_category",
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp,
	"duration_ms" integer
);
--> statement-breakpoint
ALTER TABLE "agent_session" ADD COLUMN "input_tokens" integer;--> statement-breakpoint
ALTER TABLE "agent_session" ADD COLUMN "output_tokens" integer;--> statement-breakpoint
ALTER TABLE "agent_session" ADD COLUMN "cache_read_tokens" integer;--> statement-breakpoint
ALTER TABLE "agent_session" ADD COLUMN "cache_creation_tokens" integer;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "input_tokens" integer;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "output_tokens" integer;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "cache_read_tokens" integer;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "cache_creation_tokens" integer;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "thinking_block_count" integer;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "thinking_chars" integer;--> statement-breakpoint
ALTER TABLE "capture_stream" ADD COLUMN "projected_unmatched_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_action" ADD CONSTRAINT "human_action_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "human_action_scope_started_idx" ON "human_action" USING btree ("scope_id","started_at");