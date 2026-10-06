ALTER TABLE "copilot_thread" ADD COLUMN "deleted_at" timestamp;--> statement-breakpoint
CREATE INDEX "copilot_thread_deleted_at_idx" ON "copilot_thread" USING btree ("deleted_at");