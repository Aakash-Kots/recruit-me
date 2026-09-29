ALTER TYPE "public"."company_source_kind" ADD VALUE 'url';--> statement-breakpoint
ALTER TYPE "public"."company_source_status" ADD VALUE 'syncing';--> statement-breakpoint
ALTER TYPE "public"."company_source_status" ADD VALUE 'error';--> statement-breakpoint
ALTER TYPE "public"."company_source_status" ADD VALUE 'reauth_required';--> statement-breakpoint
ALTER TABLE "company_document" ADD COLUMN "listed_updated_at" timestamp;--> statement-breakpoint
ALTER TABLE "company_source" ADD COLUMN "sync_cursor_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "company_source_next_sync_at_idx" ON "company_source" USING btree ("next_sync_at");