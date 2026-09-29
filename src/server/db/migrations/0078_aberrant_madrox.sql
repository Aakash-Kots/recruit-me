ALTER TYPE "public"."company_document_status" ADD VALUE 'indexing';--> statement-breakpoint
ALTER TYPE "public"."company_document_status" ADD VALUE 'indexed';--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'company_chunk_context';--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'company_context_rerank';--> statement-breakpoint
CREATE TABLE "company_chunk" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"heading_path" text[] DEFAULT '{}' NOT NULL,
	"content" text NOT NULL,
	"context_prefix" text NOT NULL,
	"source_fingerprint" text,
	"embedding" vector(1024),
	"embedding_model" text,
	"embedding_version" integer NOT NULL,
	"char_count" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_chunk" ADD CONSTRAINT "company_chunk_document_id_company_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."company_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_chunk" ADD CONSTRAINT "company_chunk_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_chunk_embedding_idx" ON "company_chunk" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "company_chunk_content_fts_idx" ON "company_chunk" USING gin (to_tsvector('english', "content"));--> statement-breakpoint
CREATE INDEX "company_chunk_organization_idx" ON "company_chunk" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "company_chunk_document_ordinal_idx" ON "company_chunk" USING btree ("document_id","ordinal","embedding_version");