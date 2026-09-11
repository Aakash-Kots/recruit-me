CREATE TYPE "public"."agent_message_role" AS ENUM('user', 'assistant', 'tool', 'system');--> statement-breakpoint
CREATE TYPE "public"."agent_session_status" AS ENUM('idle', 'running', 'interrupted', 'errored', 'closed');--> statement-breakpoint
CREATE TABLE "assessment_agent_message" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_session_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"role" "agent_message_role" NOT NULL,
	"payload" jsonb NOT NULL,
	"occurred_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_agent_session" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"worktree_id" text NOT NULL,
	"provider" "agent_provider" NOT NULL,
	"provider_session_id" text,
	"title" text NOT NULL,
	"status" "agent_session_status" DEFAULT 'idle' NOT NULL,
	"turn_count" integer DEFAULT 0 NOT NULL,
	"input_tokens" bigint DEFAULT 0 NOT NULL,
	"output_tokens" bigint DEFAULT 0 NOT NULL,
	"reported_cost_nano_usd" bigint DEFAULT 0 NOT NULL,
	"last_message_at" timestamp,
	"closed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_agent_message" ADD CONSTRAINT "assessment_agent_message_agent_session_id_assessment_agent_session_id_fk" FOREIGN KEY ("agent_session_id") REFERENCES "public"."assessment_agent_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD CONSTRAINT "assessment_agent_session_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_agent_session" ADD CONSTRAINT "assessment_agent_session_worktree_id_assessment_worktree_id_fk" FOREIGN KEY ("worktree_id") REFERENCES "public"."assessment_worktree"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_agent_message_session_ordinal_idx" ON "assessment_agent_message" USING btree ("agent_session_id","ordinal");--> statement-breakpoint
CREATE INDEX "assessment_agent_session_assessment_status_idx" ON "assessment_agent_session" USING btree ("assessment_id","status");--> statement-breakpoint
CREATE INDEX "assessment_agent_session_worktree_idx" ON "assessment_agent_session" USING btree ("worktree_id");--> statement-breakpoint
ALTER TABLE "assessment_session_event" ADD CONSTRAINT "assessment_session_event_agent_session_id_assessment_agent_session_id_fk" FOREIGN KEY ("agent_session_id") REFERENCES "public"."assessment_agent_session"("id") ON DELETE set null ON UPDATE no action;