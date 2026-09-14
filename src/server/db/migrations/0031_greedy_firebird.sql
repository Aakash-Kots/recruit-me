CREATE TYPE "public"."assessment_chat_message_role" AS ENUM('user', 'assistant', 'tool');--> statement-breakpoint
CREATE TYPE "public"."assessment_chat_message_status" AS ENUM('streaming', 'completed', 'failed');--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'preview_port_opened' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'preview_port_closed' BEFORE 'workbench_opened';--> statement-breakpoint
ALTER TYPE "public"."assessment_session_event_kind" ADD VALUE 'preview_opened';--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'recruiter_assessment_chat';--> statement-breakpoint
CREATE TABLE "assessment_chat_message" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"role" "assessment_chat_message_role" NOT NULL,
	"status" "assessment_chat_message_status" DEFAULT 'completed' NOT NULL,
	"payload" jsonb NOT NULL,
	"model_id" text,
	"prompt_tokens" integer,
	"completion_tokens" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_chat_thread" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"assessment_id" text NOT NULL,
	"created_by_user_id" text,
	"title" text NOT NULL,
	"last_message_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_chat_message" ADD CONSTRAINT "assessment_chat_message_thread_id_assessment_chat_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."assessment_chat_thread"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_chat_thread" ADD CONSTRAINT "assessment_chat_thread_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_chat_thread" ADD CONSTRAINT "assessment_chat_thread_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_chat_thread" ADD CONSTRAINT "assessment_chat_thread_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_chat_message_thread_ordinal_idx" ON "assessment_chat_message" USING btree ("thread_id","ordinal");--> statement-breakpoint
CREATE INDEX "assessment_chat_thread_assessment_idx" ON "assessment_chat_thread" USING btree ("assessment_id");