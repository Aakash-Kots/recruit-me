CREATE TYPE "public"."chunk_type" AS ENUM('resume_experience', 'resume_summary', 'repo_summary', 'commit_cluster', 'claim_statement');--> statement-breakpoint
CREATE TABLE "profile_chunk" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"chunk_type" "chunk_type" NOT NULL,
	"source_id" text NOT NULL,
	"content" text NOT NULL,
	"embedding" vector(1024),
	"embedding_model" text,
	"embedding_version" integer NOT NULL,
	"occurred_at" timestamp,
	"languages" text[] DEFAULT '{}' NOT NULL,
	"char_count" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile_chunk" ADD CONSTRAINT "profile_chunk_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "profile_chunk_embedding_idx" ON "profile_chunk" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "profile_chunk_content_fts_idx" ON "profile_chunk" USING gin (to_tsvector('english', "content"));--> statement-breakpoint
CREATE INDEX "profile_chunk_candidate_idx" ON "profile_chunk" USING btree ("candidate_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profile_chunk_source_idx" ON "profile_chunk" USING btree ("chunk_type","source_id","embedding_version");