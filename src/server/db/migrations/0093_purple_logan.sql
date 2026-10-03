CREATE TYPE "public"."capture_capability" AS ENUM('prompts', 'final_reply', 'tool_calls', 'permissions', 'subagents', 'edits', 'working_tree');--> statement-breakpoint
CREATE TYPE "public"."capture_event_kind" AS ENUM('hook_session_start', 'hook_user_prompt_submit', 'hook_user_prompt_expansion', 'hook_pre_tool_use', 'hook_post_tool_use', 'hook_post_tool_use_failure', 'hook_post_tool_batch', 'hook_permission_request', 'hook_permission_denied', 'hook_stop', 'hook_stop_failure', 'hook_subagent_start', 'hook_subagent_stop', 'hook_pre_compact', 'hook_post_compact', 'hook_notification', 'hook_instructions_loaded', 'hook_config_change', 'hook_post_model_switch', 'hook_cwd_changed', 'hook_task_created', 'hook_task_completed', 'hook_session_end', 'snapshot_window');--> statement-breakpoint
CREATE TYPE "public"."capture_scope_kind" AS ENUM('assessment', 'follow_up');--> statement-breakpoint
CREATE TYPE "public"."capture_source" AS ENUM('agent_hooks', 'working_tree_snapshot');--> statement-breakpoint
CREATE TABLE "capture_event" (
	"id" text PRIMARY KEY NOT NULL,
	"stream_id" text NOT NULL,
	"seq" text NOT NULL,
	"kind" "capture_event_kind" NOT NULL,
	"payload_version" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"blob_key" text,
	"blob_sha256" text,
	"emitter_occurred_at" timestamp,
	"sent_at" timestamp,
	"received_at" timestamp NOT NULL,
	"occurred_at" timestamp NOT NULL,
	CONSTRAINT "capture_event_stream_seq_unique" UNIQUE("stream_id","seq"),
	CONSTRAINT "capture_event_blob_pair_check" CHECK (("capture_event"."blob_key" is null) = ("capture_event"."blob_sha256" is null))
);
--> statement-breakpoint
CREATE TABLE "capture_scope" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" "capture_scope_kind" NOT NULL,
	"assessment_id" text,
	"follow_up_id" text,
	"organization_id" text NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"role_assessment_id" text NOT NULL,
	"disclosure_version" integer NOT NULL,
	"recording_consent_version" integer,
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "capture_scope_subject_check" CHECK (("capture_scope"."kind" = 'assessment' and "capture_scope"."assessment_id" is not null and "capture_scope"."follow_up_id" is null) or ("capture_scope"."kind" = 'follow_up' and "capture_scope"."follow_up_id" is not null and "capture_scope"."assessment_id" is null)),
	CONSTRAINT "capture_scope_ended_after_started_check" CHECK ("capture_scope"."ended_at" is null or "capture_scope"."ended_at" >= "capture_scope"."started_at")
);
--> statement-breakpoint
CREATE TABLE "capture_stream" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"source" "capture_source" NOT NULL,
	"provider" "agent_provider",
	"source_key" text,
	"capabilities" "capture_capability"[] NOT NULL,
	"first_event_at" timestamp,
	"last_event_at" timestamp,
	"event_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "capture_stream_scope_source_key_unique" UNIQUE NULLS NOT DISTINCT("scope_id","source","source_key")
);
--> statement-breakpoint
ALTER TABLE "capture_event" ADD CONSTRAINT "capture_event_stream_id_capture_stream_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."capture_stream"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_scope" ADD CONSTRAINT "capture_scope_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_scope" ADD CONSTRAINT "capture_scope_follow_up_id_assessment_follow_up_id_fk" FOREIGN KEY ("follow_up_id") REFERENCES "public"."assessment_follow_up"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_scope" ADD CONSTRAINT "capture_scope_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_scope" ADD CONSTRAINT "capture_scope_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_scope" ADD CONSTRAINT "capture_scope_role_assessment_id_role_assessment_id_fk" FOREIGN KEY ("role_assessment_id") REFERENCES "public"."role_assessment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_stream" ADD CONSTRAINT "capture_stream_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "capture_event_stream_occurred_idx" ON "capture_event" USING btree ("stream_id","occurred_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "capture_scope_assessment_idx" ON "capture_scope" USING btree ("assessment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "capture_scope_follow_up_idx" ON "capture_scope" USING btree ("follow_up_id");--> statement-breakpoint
CREATE INDEX "capture_scope_organization_idx" ON "capture_scope" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "capture_scope_role_assessment_idx" ON "capture_scope" USING btree ("role_assessment_id");--> statement-breakpoint
CREATE INDEX "capture_stream_scope_idx" ON "capture_stream" USING btree ("scope_id");