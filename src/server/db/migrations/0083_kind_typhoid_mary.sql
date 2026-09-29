CREATE TYPE "public"."agentic_capture_consent_version" AS ENUM('v1');--> statement-breakpoint
CREATE TYPE "public"."agentic_capture_project_status" AS ENUM('pending', 'included', 'excluded');--> statement-breakpoint
CREATE TYPE "public"."agentic_capture_session_source" AS ENUM('backfill', 'live');--> statement-breakpoint
CREATE TABLE "agentic_capture_device" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"setup_nonce" text NOT NULL,
	"consent_version" "agentic_capture_consent_version" NOT NULL,
	"hostname" text NOT NULL,
	"platform" text NOT NULL,
	"cli_version" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"last_seen_at" timestamp,
	"revoked_at" timestamp,
	CONSTRAINT "agentic_capture_device_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "agentic_capture_device_setup_nonce_unique" UNIQUE("setup_nonce")
);
--> statement-breakpoint
CREATE TABLE "agentic_capture_project" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"project_key" text NOT NULL,
	"display_name" text NOT NULL,
	"git_remote" text,
	"status" "agentic_capture_project_status" NOT NULL,
	"status_changed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agentic_capture_session" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"project_id" text NOT NULL,
	"device_id" text,
	"claude_session_id" text NOT NULL,
	"agent_id" text DEFAULT '' NOT NULL,
	"source" "agentic_capture_session_source" NOT NULL,
	"acknowledged_offset" bigint DEFAULT 0 NOT NULL,
	"condensed_bytes" bigint DEFAULT 0 NOT NULL,
	"record_count" integer DEFAULT 0 NOT NULL,
	"prompt_count" integer DEFAULT 0 NOT NULL,
	"tool_use_count" integer DEFAULT 0 NOT NULL,
	"claude_version" text,
	"model" text,
	"first_event_at" timestamp,
	"last_event_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agentic_capture_device" ADD CONSTRAINT "agentic_capture_device_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agentic_capture_project" ADD CONSTRAINT "agentic_capture_project_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agentic_capture_session" ADD CONSTRAINT "agentic_capture_session_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agentic_capture_session" ADD CONSTRAINT "agentic_capture_session_project_id_agentic_capture_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."agentic_capture_project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agentic_capture_session" ADD CONSTRAINT "agentic_capture_session_device_id_agentic_capture_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."agentic_capture_device"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agentic_capture_device_profile_idx" ON "agentic_capture_device" USING btree ("candidate_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "agentic_capture_project_profile_key_idx" ON "agentic_capture_project" USING btree ("candidate_profile_id","project_key");--> statement-breakpoint
CREATE UNIQUE INDEX "agentic_capture_session_profile_session_agent_idx" ON "agentic_capture_session" USING btree ("candidate_profile_id","claude_session_id","agent_id");--> statement-breakpoint
CREATE INDEX "agentic_capture_session_project_idx" ON "agentic_capture_session" USING btree ("project_id");