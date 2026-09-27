CREATE TYPE "public"."ai_collaboration_digest_scope" AS ENUM('window', 'session');--> statement-breakpoint
CREATE TABLE "assessment_ai_collaboration_digest" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"attempt" integer NOT NULL,
	"assessment_id" text NOT NULL,
	"agent_session_id" text NOT NULL,
	"scope" "ai_collaboration_digest_scope" NOT NULL,
	"window_key" text,
	"window_ordinal" integer,
	"prompt_version" integer NOT NULL,
	"model_id" text NOT NULL,
	"provider_slug" text,
	"digest" jsonb NOT NULL,
	"source_char_count" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_ai_collaboration_digest" ADD CONSTRAINT "assessment_ai_collaboration_digest_run_id_assessment_eval_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."assessment_eval_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_ai_collaboration_digest" ADD CONSTRAINT "assessment_ai_collaboration_digest_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_ai_collaboration_digest" ADD CONSTRAINT "assessment_ai_collaboration_digest_agent_session_id_assessment_agent_session_id_fk" FOREIGN KEY ("agent_session_id") REFERENCES "public"."assessment_agent_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_ai_collaboration_digest_window_uq" ON "assessment_ai_collaboration_digest" USING btree ("run_id","attempt","agent_session_id","window_key") WHERE scope = 'window';--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_ai_collaboration_digest_session_uq" ON "assessment_ai_collaboration_digest" USING btree ("run_id","attempt","agent_session_id") WHERE scope = 'session';--> statement-breakpoint
CREATE INDEX "assessment_ai_collaboration_digest_assessment_idx" ON "assessment_ai_collaboration_digest" USING btree ("assessment_id");