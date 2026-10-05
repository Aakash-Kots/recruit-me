ALTER TYPE "public"."capture_annotation_kind" ADD VALUE 'recording_observation';--> statement-breakpoint
ALTER TABLE "capture_annotation" DROP CONSTRAINT "capture_annotation_model_unique";--> statement-breakpoint
ALTER TABLE "capture_annotation" DROP CONSTRAINT "capture_annotation_rule_unique";--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD COLUMN "range_start" timestamp;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD COLUMN "range_end" timestamp;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD COLUMN "item_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "capture_annotation_item_unique" ON "capture_annotation" USING btree ("run_id","item_key") WHERE item_key is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "capture_annotation_subject_unique" ON "capture_annotation" USING btree ("run_id","subject_key") WHERE run_id is not null and item_key is null;--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_rule_unique" UNIQUE NULLS NOT DISTINCT("scope_id","session_record_id","kind","metric_name","version","subject_key","item_key");--> statement-breakpoint
ALTER TABLE "capture_annotation" ADD CONSTRAINT "capture_annotation_range_check" CHECK (("capture_annotation"."range_start" is null) = ("capture_annotation"."range_end" is null) and ("capture_annotation"."range_start" is null or "capture_annotation"."range_start" <= "capture_annotation"."range_end"));