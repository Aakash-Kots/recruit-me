CREATE TYPE "public"."llm_call_stage" AS ENUM('resume_parse', 'resume_skill_classification', 'claim_extraction', 'commit_summary', 'claim_adjudication', 'query_understanding', 'chunk_embedding', 'query_embedding', 'candidate_rerank', 'claim_rerank');--> statement-breakpoint
CREATE TABLE "llm_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"stage" "llm_call_stage" NOT NULL,
	"model_id" text NOT NULL,
	"provider_slug" text,
	"prompt_tokens" integer NOT NULL,
	"completion_tokens" integer NOT NULL,
	"cached_prompt_tokens" integer,
	"cache_write_tokens" integer,
	"cost_nano_usd" bigint,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "llm_usage_stage_created_idx" ON "llm_usage" USING btree ("stage","created_at");