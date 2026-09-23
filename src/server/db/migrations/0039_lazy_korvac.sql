ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'context_compacted' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_command_expanded' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_permission_requested' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_permission_denied' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_tool_batch_completed' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_notification' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_instructions_loaded' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_config_changed' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_model_switched' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_cwd_changed' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_task_created' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'agent_task_completed' BEFORE 'workbench_opened';--> statement-breakpoint
DROP INDEX "assessment_agent_session_provider_session_idx";--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "agent_id" text;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "agent_type" text;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "parent_agent_session_id" text;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "parent_tool_use_id" text;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "permission_mode" text;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "effort_level" text;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "cache_read_tokens" bigint;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "cache_creation_tokens" bigint;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD COLUMN "total_duration_ms" bigint;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ADD COLUMN "subagent_count" integer;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ADD COLUMN "subagent_tool_call_count" integer;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ADD COLUMN "subagent_type_counts" jsonb;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ADD COLUMN "permission_prompt_count" integer;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ADD COLUMN "compaction_count" integer;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ADD COLUMN "plan_mode_prompt_count" integer;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD CONSTRAINT "assessment_agent_session_parent_agent_session_id_assessment_agent_session_id_fk" FOREIGN KEY ("parent_agent_session_id") REFERENCES "public"."assessment_agent_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_agent_session_parent_idx" ON "assessment_agent_session" USING btree ("parent_agent_session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_agent_session_provider_session_idx" ON "assessment_agent_session" USING btree ("assessment_id","provider_session_id",coalesce("agent_id", '')) WHERE provider_session_id is not null;