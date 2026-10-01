CREATE TYPE "public"."simulation_audio_output" AS ENUM('headphones', 'speakers');--> statement-breakpoint
CREATE TYPE "public"."simulation_call_end_reason" AS ENUM('candidate_hung_up', 'caller_hung_up', 'call_cap_reached', 'time_expired', 'connection_lost', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."simulation_conversation_event_kind" AS ENUM('connected', 'connection_dropped', 'connection_resumed', 'provider_reconnected', 'note_injected', 'tool_called', 'mood_changed', 'wrap_up_sent', 'captions_toggled', 'audio_output_declared', 'ended');--> statement-breakpoint
CREATE TYPE "public"."simulation_conversation_purpose" AS ENUM('assessment', 'preview');--> statement-breakpoint
CREATE TYPE "public"."simulation_conversation_status" AS ENUM('pending', 'live', 'ended');--> statement-breakpoint
CREATE TYPE "public"."simulation_modality" AS ENUM('voice');--> statement-breakpoint
CREATE TYPE "public"."simulation_speaker" AS ENUM('candidate', 'persona');--> statement-breakpoint
CREATE TYPE "public"."simulation_voice_provider" AS ENUM('gemini_live');--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'simulation_call';--> statement-breakpoint
CREATE TABLE "simulation_conversation" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"assessment_id" text,
	"role_assessment_id" text NOT NULL,
	"exercise_id" text NOT NULL,
	"purpose" "simulation_conversation_purpose" NOT NULL,
	"modality" "simulation_modality" DEFAULT 'voice' NOT NULL,
	"status" "simulation_conversation_status" DEFAULT 'pending' NOT NULL,
	"end_reason" "simulation_call_end_reason",
	"started_at" timestamp,
	"ended_at" timestamp,
	"last_connected_at" timestamp,
	"provider" "simulation_voice_provider" NOT NULL,
	"model_id" text NOT NULL,
	"voice" text NOT NULL,
	"prompt_version" integer NOT NULL,
	"scenario_snapshot" jsonb NOT NULL,
	"provider_resumption_handle" text,
	"audio_output" "simulation_audio_output",
	"cost_nano_usd" bigint DEFAULT 0 NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "simulation_conversation_purpose_assessment_check" CHECK (("simulation_conversation"."purpose" = 'assessment') = ("simulation_conversation"."assessment_id" is not null)),
	CONSTRAINT "simulation_conversation_ended_check" CHECK (("simulation_conversation"."status" = 'ended') = ("simulation_conversation"."ended_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "simulation_conversation_event" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"kind" "simulation_conversation_event_kind" NOT NULL,
	"at_ms" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "simulation_conversation_turn" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"speaker" "simulation_speaker" NOT NULL,
	"text" text NOT NULL,
	"heard_text" text,
	"started_ms" integer NOT NULL,
	"ended_ms" integer NOT NULL,
	"interrupted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "exercises_last_tested_hash" text;--> statement-breakpoint
ALTER TABLE "simulation_conversation" ADD CONSTRAINT "simulation_conversation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulation_conversation" ADD CONSTRAINT "simulation_conversation_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulation_conversation" ADD CONSTRAINT "simulation_conversation_role_assessment_id_role_assessment_id_fk" FOREIGN KEY ("role_assessment_id") REFERENCES "public"."role_assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulation_conversation" ADD CONSTRAINT "simulation_conversation_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulation_conversation_event" ADD CONSTRAINT "simulation_conversation_event_conversation_id_simulation_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."simulation_conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulation_conversation_turn" ADD CONSTRAINT "simulation_conversation_turn_conversation_id_simulation_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."simulation_conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "simulation_conversation_exercise_idx" ON "simulation_conversation" USING btree ("assessment_id","exercise_id") WHERE purpose = 'assessment';--> statement-breakpoint
CREATE INDEX "simulation_conversation_org_purpose_created_idx" ON "simulation_conversation" USING btree ("organization_id","purpose","created_at");--> statement-breakpoint
CREATE INDEX "simulation_conversation_event_conversation_idx" ON "simulation_conversation_event" USING btree ("conversation_id","at_ms");--> statement-breakpoint
CREATE UNIQUE INDEX "simulation_conversation_turn_ordinal_idx" ON "simulation_conversation_turn" USING btree ("conversation_id","ordinal");