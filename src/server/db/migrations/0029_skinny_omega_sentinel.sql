CREATE TYPE "public"."prompt_score_status" AS ENUM('pending', 'scored', 'failed');--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'workbench_prompt_score';--> statement-breakpoint
CREATE TABLE "assessment_prompt" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"agent_session_id" text NOT NULL,
	"session_event_id" text NOT NULL,
	"char_count" integer NOT NULL,
	"word_count" integer NOT NULL,
	"ms_since_previous_prompt" bigint,
	"ms_since_previous_turn_end" bigint,
	"score_status" "prompt_score_status" DEFAULT 'pending' NOT NULL,
	"quality_score" integer,
	"quality_dimensions" jsonb,
	"quality_rationale" text,
	"scoring_model_id" text,
	"scored_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_prompt" ADD CONSTRAINT "assessment_prompt_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_prompt" ADD CONSTRAINT "assessment_prompt_agent_session_id_assessment_agent_session_id_fk" FOREIGN KEY ("agent_session_id") REFERENCES "public"."assessment_agent_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_prompt" ADD CONSTRAINT "assessment_prompt_session_event_id_assessment_session_event_id_fk" FOREIGN KEY ("session_event_id") REFERENCES "public"."assessment_session_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_prompt_session_event_idx" ON "assessment_prompt" USING btree ("session_event_id");--> statement-breakpoint
CREATE INDEX "assessment_prompt_assessment_idx" ON "assessment_prompt" USING btree ("assessment_id");