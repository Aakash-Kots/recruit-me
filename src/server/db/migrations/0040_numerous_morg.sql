CREATE TYPE "public"."code_edit_origin" AS ENUM('agent_tool');--> statement-breakpoint
CREATE TYPE "public"."code_edit_status" AS ENUM('proposed', 'applied', 'modified', 'rejected', 'failed');--> statement-breakpoint
CREATE TABLE "assessment_code_edit" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"worktree_id" text NOT NULL,
	"agent_session_id" text,
	"provider" "agent_provider",
	"origin" "code_edit_origin" NOT NULL,
	"status" "code_edit_status" NOT NULL,
	"client_edit_id" text NOT NULL,
	"tool_use_id" text,
	"prompt_id" text,
	"tool_name" text,
	"path" text NOT NULL,
	"proposed_at" timestamp,
	"resolved_at" timestamp,
	"before_sha256" text,
	"after_sha256" text,
	"patch" text DEFAULT '' NOT NULL,
	"proposed_patch" text,
	"patch_truncated" boolean DEFAULT false NOT NULL,
	"lines_added" integer DEFAULT 0 NOT NULL,
	"lines_removed" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ADD COLUMN "rejected_edit_count" integer;--> statement-breakpoint
ALTER TABLE "assessment_workbench_metrics" ADD COLUMN "modified_edit_count" integer;--> statement-breakpoint
ALTER TABLE "assessment_code_edit" ADD CONSTRAINT "assessment_code_edit_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_code_edit" ADD CONSTRAINT "assessment_code_edit_worktree_id_assessment_worktree_id_fk" FOREIGN KEY ("worktree_id") REFERENCES "public"."assessment_worktree"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_code_edit" ADD CONSTRAINT "assessment_code_edit_agent_session_id_assessment_agent_session_id_fk" FOREIGN KEY ("agent_session_id") REFERENCES "public"."assessment_agent_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_code_edit_client_idx" ON "assessment_code_edit" USING btree ("assessment_id","client_edit_id");--> statement-breakpoint
CREATE INDEX "assessment_code_edit_path_idx" ON "assessment_code_edit" USING btree ("assessment_id","path");--> statement-breakpoint
CREATE INDEX "assessment_code_edit_session_status_idx" ON "assessment_code_edit" USING btree ("agent_session_id","status");