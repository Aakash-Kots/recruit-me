CREATE TYPE "public"."assessment_session_event_kind" AS ENUM('sandbox_created', 'sandbox_resumed', 'sandbox_paused', 'sandbox_terminated', 'sandbox_booted', 'terminal_command_executed', 'branch_pushed', 'agent_credential_connected', 'agent_session_started', 'agent_session_closed', 'prompt_submitted', 'agent_turn_completed', 'agent_turn_interrupted', 'agent_turn_failed', 'agent_tool_used', 'worktree_created', 'worktree_deleted', 'file_saved', 'workbench_opened', 'workbench_heartbeat', 'visibility_changed', 'idle_started', 'idle_ended', 'panel_toggled', 'terminal_toggled', 'tab_switched', 'worktree_switched', 'file_opened', 'diff_panel_dwell', 'diff_file_viewed');--> statement-breakpoint
CREATE TYPE "public"."session_event_source" AS ENUM('browser', 'daemon', 'server');--> statement-breakpoint
CREATE TABLE "assessment_session_event" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"sandbox_id" text,
	"worktree_id" text,
	"agent_session_id" text,
	"kind" "assessment_session_event_kind" NOT NULL,
	"source" "session_event_source" NOT NULL,
	"payload" jsonb NOT NULL,
	"client_event_id" text NOT NULL,
	"occurred_at" timestamp NOT NULL,
	"received_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_session_event" ADD CONSTRAINT "assessment_session_event_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_session_event" ADD CONSTRAINT "assessment_session_event_sandbox_id_assessment_sandbox_id_fk" FOREIGN KEY ("sandbox_id") REFERENCES "public"."assessment_sandbox"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_session_event" ADD CONSTRAINT "assessment_session_event_worktree_id_assessment_worktree_id_fk" FOREIGN KEY ("worktree_id") REFERENCES "public"."assessment_worktree"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_session_event_client_event_idx" ON "assessment_session_event" USING btree ("assessment_id","client_event_id");--> statement-breakpoint
CREATE INDEX "assessment_session_event_occurred_idx" ON "assessment_session_event" USING btree ("assessment_id","occurred_at");--> statement-breakpoint
CREATE INDEX "assessment_session_event_kind_occurred_idx" ON "assessment_session_event" USING btree ("assessment_id","kind","occurred_at");