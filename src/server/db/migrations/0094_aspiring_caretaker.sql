CREATE TYPE "public"."agent_span_kind" AS ENUM('tool_call', 'permission', 'subagent', 'compaction', 'task', 'config_change', 'instructions_loaded', 'notification', 'model_switch');--> statement-breakpoint
CREATE TYPE "public"."agent_span_outcome" AS ENUM('succeeded', 'failed', 'interrupted', 'allowed', 'denied', 'open');--> statement-breakpoint
CREATE TYPE "public"."agent_turn_outcome" AS ENUM('completed', 'interrupted', 'failed', 'blocked', 'open');--> statement-breakpoint
CREATE TYPE "public"."capture_annotation_kind" AS ENUM('metric');--> statement-breakpoint
CREATE TYPE "public"."capture_annotation_producer" AS ENUM('rule');--> statement-breakpoint
CREATE TYPE "public"."capture_metric_name" AS ENUM('prompt_count', 'median_prompt_gap_ms', 'median_prompt_chars', 'interrupt_count', 'failed_turn_count', 'plan_mode_prompt_count', 'tool_use_count', 'permission_prompt_count', 'compaction_count', 'subagent_tool_call_count', 'session_count', 'subagent_count', 'subagent_type_counts', 'rejected_edit_count', 'modified_edit_count', 'manual_lines_changed', 'attributed_line_coverage');--> statement-breakpoint
CREATE TYPE "public"."claude_permission_mode" AS ENUM('default', 'plan', 'acceptEdits', 'bypassPermissions', 'dontAsk', 'auto');--> statement-breakpoint
CREATE TYPE "public"."claude_session_start_source" AS ENUM('startup', 'resume', 'clear', 'compact', 'fork');--> statement-breakpoint
CREATE TYPE "public"."claude_stop_failure_kind" AS ENUM('rate_limit', 'authentication_failed', 'oauth_org_not_allowed', 'account_on_hold', 'billing_error', 'cloud_credential_error', 'other');--> statement-breakpoint
CREATE TYPE "public"."code_change_attribution_basis" AS ENUM('edit_hook', 'command_window', 'turn_window', 'no_agent_writer', 'inferred');--> statement-breakpoint
CREATE TYPE "public"."code_change_origin" AS ENUM('agent_tool', 'agent_shell', 'human', 'unattributed');--> statement-breakpoint
CREATE TYPE "public"."code_change_status" AS ENUM('proposed', 'applied', 'modified', 'rejected', 'failed');--> statement-breakpoint
CREATE TYPE "public"."recording_gap_reason" AS ENUM('before_first_take', 'share_stopped', 'device_lost', 'page_closed', 'not_uploaded', 'still_uploading');--> statement-breakpoint
CREATE TYPE "public"."verification_category" AS ENUM('test', 'build', 'lint', 'typecheck');--> statement-breakpoint
CREATE TABLE "agent_session" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"projector_version" integer NOT NULL,
	"provider" "agent_provider" NOT NULL,
	"provider_session_id" text NOT NULL,
	"parent_session_id" text,
	"parent_span_id" text,
	"subagent_type" text,
	"start_source" "claude_session_start_source",
	"model" text,
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "agent_span" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"projector_version" integer NOT NULL,
	"turn_id" text,
	"session_id" text NOT NULL,
	"parent_span_id" text,
	"kind" "agent_span_kind" NOT NULL,
	"tool_name" text,
	"tool_use_id" text,
	"target_paths" text[] NOT NULL,
	"outcome" "agent_span_outcome",
	"verification_category" "verification_category",
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp,
	"detail" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_turn" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"projector_version" integer NOT NULL,
	"session_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"prompt_text" text NOT NULL,
	"prompt_chars" integer NOT NULL,
	"prompt_truncated" boolean NOT NULL,
	"expanded_command" text,
	"permission_mode" "claude_permission_mode",
	"outcome" "agent_turn_outcome" NOT NULL,
	"failure_kind" "claude_stop_failure_kind",
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp,
	"final_reply" text,
	"final_reply_truncated" boolean NOT NULL,
	"plan_text" text,
	"plan_truncated" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capture_annotation" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"subject_key" text,
	"kind" "capture_annotation_kind" NOT NULL,
	"producer" "capture_annotation_producer" NOT NULL,
	"version" integer NOT NULL,
	"metric_name" "capture_metric_name",
	"value_numeric" numeric,
	"value" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "capture_annotation_rule_unique" UNIQUE NULLS NOT DISTINCT("scope_id","kind","metric_name","version","subject_key"),
	CONSTRAINT "capture_annotation_metric_name_check" CHECK (("capture_annotation"."metric_name" is not null) = ("capture_annotation"."kind" = 'metric'))
);
--> statement-breakpoint
CREATE TABLE "commit" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"projector_version" integer NOT NULL,
	"sha" text NOT NULL,
	"message" text NOT NULL,
	"authored_at" timestamp NOT NULL,
	"committed_at" timestamp NOT NULL,
	"lines_added" integer NOT NULL,
	"lines_removed" integer NOT NULL,
	"files_changed" integer,
	"after_deadline" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "code_change" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"projector_version" integer NOT NULL,
	"origin" "code_change_origin" NOT NULL,
	"attribution_basis" "code_change_attribution_basis" NOT NULL,
	"candidate_span_ids" text[],
	"status" "code_change_status" NOT NULL,
	"path" text NOT NULL,
	"turn_id" text,
	"span_id" text,
	"session_id" text,
	"patch" text NOT NULL,
	"proposed_patch" text,
	"patch_truncated" boolean NOT NULL,
	"lines_added" integer NOT NULL,
	"lines_removed" integer NOT NULL,
	"kept_lines" integer,
	"rewritten_lines" integer,
	"reverted_lines" integer,
	"proposed_at" timestamp,
	"resolved_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "media_coverage" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"projector_version" integer NOT NULL,
	"recording_id" text NOT NULL,
	"stream" "assessment_recording_stream" NOT NULL,
	"covered" boolean NOT NULL,
	"gap_reason" "recording_gap_reason",
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "capture_scope" ADD COLUMN "projected_version" integer;--> statement-breakpoint
ALTER TABLE "capture_scope" ADD COLUMN "projected_at" timestamp;--> statement-breakpoint
ALTER TABLE "capture_scope" ADD COLUMN "projected_recording_segment_count" integer;--> statement-breakpoint
ALTER TABLE "capture_scope" ADD COLUMN "projected_commit_count" integer;--> statement-breakpoint
ALTER TABLE "capture_stream" ADD COLUMN "projected_event_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "capture_stream" ADD COLUMN "projected_version" integer;--> statement-breakpoint
ALTER TABLE "capture_stream" ADD COLUMN "projected_at" timestamp;--> statement-breakpoint
ALTER TABLE "agent_session" ADD CONSTRAINT "agent_session_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_session" ADD CONSTRAINT "agent_session_parent_session_id_agent_session_id_fk" FOREIGN KEY ("parent_session_id") REFERENCES "public"."agent_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_span" ADD CONSTRAINT "agent_span_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_span" ADD CONSTRAINT "agent_span_turn_id_agent_turn_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."agent_turn"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_span" ADD CONSTRAINT "agent_span_session_id_agent_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agent_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD CONSTRAINT "agent_turn_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD CONSTRAINT "agent_turn_session_id_agent_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agent_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commit" ADD CONSTRAINT "commit_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_change" ADD CONSTRAINT "code_change_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_change" ADD CONSTRAINT "code_change_turn_id_agent_turn_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."agent_turn"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_change" ADD CONSTRAINT "code_change_span_id_agent_span_id_fk" FOREIGN KEY ("span_id") REFERENCES "public"."agent_span"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_change" ADD CONSTRAINT "code_change_session_id_agent_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agent_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_coverage" ADD CONSTRAINT "media_coverage_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_coverage" ADD CONSTRAINT "media_coverage_recording_id_assessment_recording_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."assessment_recording"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_session_scope_idx" ON "agent_session" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "agent_session_parent_session_idx" ON "agent_session" USING btree ("parent_session_id");--> statement-breakpoint
CREATE INDEX "agent_session_parent_span_idx" ON "agent_session" USING btree ("parent_span_id");--> statement-breakpoint
CREATE INDEX "agent_span_scope_started_idx" ON "agent_span" USING btree ("scope_id","started_at");--> statement-breakpoint
CREATE INDEX "agent_span_turn_idx" ON "agent_span" USING btree ("turn_id");--> statement-breakpoint
CREATE INDEX "agent_span_session_idx" ON "agent_span" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "agent_span_parent_span_idx" ON "agent_span" USING btree ("parent_span_id");--> statement-breakpoint
CREATE INDEX "agent_turn_scope_started_idx" ON "agent_turn" USING btree ("scope_id","started_at");--> statement-breakpoint
CREATE INDEX "agent_turn_session_idx" ON "agent_turn" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "commit_scope_sha_idx" ON "commit" USING btree ("scope_id","sha");--> statement-breakpoint
CREATE INDEX "code_change_scope_path_idx" ON "code_change" USING btree ("scope_id","path");--> statement-breakpoint
CREATE INDEX "code_change_turn_idx" ON "code_change" USING btree ("turn_id");--> statement-breakpoint
CREATE INDEX "media_coverage_scope_started_idx" ON "media_coverage" USING btree ("scope_id","started_at");