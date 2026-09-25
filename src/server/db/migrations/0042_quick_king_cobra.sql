CREATE TYPE "public"."copilot_message_role" AS ENUM('user', 'assistant', 'tool');--> statement-breakpoint
CREATE TYPE "public"."copilot_message_status" AS ENUM('streaming', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "copilot_message" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"role" "copilot_message_role" NOT NULL,
	"status" "copilot_message_status" DEFAULT 'completed' NOT NULL,
	"payload" jsonb NOT NULL,
	"model_id" text,
	"prompt_tokens" integer,
	"completion_tokens" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "copilot_thread" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"title" text NOT NULL,
	"last_message_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP TABLE "assessment_chat_message" CASCADE;--> statement-breakpoint
DROP TABLE "assessment_chat_thread" CASCADE;--> statement-breakpoint
ALTER TABLE "copilot_message" ADD CONSTRAINT "copilot_message_thread_id_copilot_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."copilot_thread"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copilot_thread" ADD CONSTRAINT "copilot_thread_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copilot_thread" ADD CONSTRAINT "copilot_thread_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "copilot_message_thread_ordinal_idx" ON "copilot_message" USING btree ("thread_id","ordinal");--> statement-breakpoint
CREATE INDEX "copilot_thread_org_author_last_message_idx" ON "copilot_thread" USING btree ("organization_id","created_by_user_id","last_message_at");--> statement-breakpoint
CREATE INDEX "copilot_thread_org_last_message_idx" ON "copilot_thread" USING btree ("organization_id","last_message_at");--> statement-breakpoint
DROP TYPE "public"."assessment_chat_message_role";--> statement-breakpoint
DROP TYPE "public"."assessment_chat_message_status";