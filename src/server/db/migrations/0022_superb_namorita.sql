CREATE TYPE "public"."github_import_batch_status" AS ENUM('pending', 'running', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."github_import_item_status" AS ENUM('pending', 'running', 'imported', 'skipped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."platform_role" AS ENUM('member', 'admin');--> statement-breakpoint
CREATE TABLE "github_import_batch" (
	"id" text PRIMARY KEY NOT NULL,
	"created_by_user_id" text,
	"status" "github_import_batch_status" DEFAULT 'pending' NOT NULL,
	"is_searchable_on_import" boolean DEFAULT false NOT NULL,
	"note" text,
	"total_count" integer DEFAULT 0 NOT NULL,
	"imported_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "github_import_item" (
	"id" text PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"login" text NOT NULL,
	"status" "github_import_item_status" DEFAULT 'pending' NOT NULL,
	"candidate_profile_id" text,
	"is_retryable" boolean DEFAULT true NOT NULL,
	"error" text,
	"started_at" timestamp,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "platform_role" "platform_role" DEFAULT 'member' NOT NULL;--> statement-breakpoint
ALTER TABLE "github_import_batch" ADD CONSTRAINT "github_import_batch_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_import_item" ADD CONSTRAINT "github_import_item_batch_id_github_import_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."github_import_batch"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_import_item" ADD CONSTRAINT "github_import_item_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "github_import_item_batch_login_idx" ON "github_import_item" USING btree ("batch_id","login");--> statement-breakpoint
CREATE INDEX "github_import_item_batch_status_idx" ON "github_import_item" USING btree ("batch_id","status");