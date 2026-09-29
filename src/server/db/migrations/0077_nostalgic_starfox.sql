CREATE TYPE "public"."company_document_status" AS ENUM('pending', 'processing', 'parsed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."company_document_type" AS ENUM('handbook', 'prd', 'roadmap', 'engineering_standards', 'issue', 'page', 'blog', 'repo_doc', 'other');--> statement-breakpoint
CREATE TYPE "public"."company_source_kind" AS ENUM('upload');--> statement-breakpoint
CREATE TYPE "public"."company_source_status" AS ENUM('idle');--> statement-breakpoint
ALTER TYPE "public"."llm_call_stage" ADD VALUE 'company_document_transcription';--> statement-breakpoint
CREATE TABLE "company_document" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"source_id" text NOT NULL,
	"external_id" text NOT NULL,
	"title" text NOT NULL,
	"uri" text,
	"original_filename" text,
	"content_type" text,
	"byte_size" integer,
	"storage_key" text,
	"parsed_markdown" text,
	"content_hash" text,
	"version" integer DEFAULT 0 NOT NULL,
	"is_truncated" boolean DEFAULT false NOT NULL,
	"status" "company_document_status" DEFAULT 'pending' NOT NULL,
	"ingest_error" text,
	"document_type" "company_document_type" NOT NULL,
	"extract_facts" boolean DEFAULT true NOT NULL,
	"source_updated_at" timestamp NOT NULL,
	"ingest_started_at" timestamp,
	"parsed_at" timestamp,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_source" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"kind" "company_source_kind" NOT NULL,
	"config" jsonb NOT NULL,
	"sync_cursor" jsonb,
	"status" "company_source_status" DEFAULT 'idle' NOT NULL,
	"last_synced_at" timestamp,
	"last_sync_error" text,
	"next_sync_at" timestamp,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_document" ADD CONSTRAINT "company_document_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_document" ADD CONSTRAINT "company_document_source_id_company_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."company_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_document" ADD CONSTRAINT "company_document_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_source" ADD CONSTRAINT "company_source_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_source" ADD CONSTRAINT "company_source_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_document_source_external_uq" ON "company_document" USING btree ("source_id","external_id");--> statement-breakpoint
CREATE INDEX "company_document_org_status_idx" ON "company_document" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "company_source_org_idx" ON "company_source" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "company_source_org_upload_uq" ON "company_source" USING btree ("organization_id") WHERE kind = 'upload';