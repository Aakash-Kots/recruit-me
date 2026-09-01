CREATE TYPE "public"."github_commit_exclusion_reason" AS ENUM('bulk_import', 'implausible_cadence');--> statement-breakpoint
CREATE TYPE "public"."github_sync_status" AS ENUM('pending', 'syncing', 'synced', 'failed');--> statement-breakpoint
CREATE TABLE "candidate_profile" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"headline" text,
	"location" text,
	"years_experience" integer,
	"is_searchable" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_profile_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "github_account" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"github_user_node_id" text NOT NULL,
	"github_user_database_id" text NOT NULL,
	"login" text NOT NULL,
	"sync_status" "github_sync_status" DEFAULT 'pending' NOT NULL,
	"sync_started_at" timestamp,
	"last_synced_at" timestamp,
	"last_sync_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "github_account_candidate_profile_id_unique" UNIQUE("candidate_profile_id")
);
--> statement-breakpoint
CREATE TABLE "github_commit" (
	"id" text PRIMARY KEY NOT NULL,
	"github_repository_id" text NOT NULL,
	"sha" text NOT NULL,
	"message" text NOT NULL,
	"authored_at" timestamp NOT NULL,
	"committed_at" timestamp NOT NULL,
	"additions" integer DEFAULT 0 NOT NULL,
	"deletions" integer DEFAULT 0 NOT NULL,
	"changed_file_count" integer,
	"exclusion_reason" "github_commit_exclusion_reason"
);
--> statement-breakpoint
CREATE TABLE "github_repository" (
	"id" text PRIMARY KEY NOT NULL,
	"github_account_id" text NOT NULL,
	"github_repo_id" text NOT NULL,
	"owner_login" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_fork" boolean DEFAULT false NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"stargazer_count" integer DEFAULT 0 NOT NULL,
	"primary_language" text,
	"topics" text[] DEFAULT '{}' NOT NULL,
	"pushed_at" timestamp,
	"commits_synced_through_at" timestamp,
	"total_commit_count" integer DEFAULT 0 NOT NULL,
	"candidate_commit_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "github_repository_language" (
	"id" text PRIMARY KEY NOT NULL,
	"github_repository_id" text NOT NULL,
	"language" text NOT NULL,
	"byte_count" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "candidate_profile" ADD CONSTRAINT "candidate_profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_account" ADD CONSTRAINT "github_account_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_commit" ADD CONSTRAINT "github_commit_github_repository_id_github_repository_id_fk" FOREIGN KEY ("github_repository_id") REFERENCES "public"."github_repository"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_repository" ADD CONSTRAINT "github_repository_github_account_id_github_account_id_fk" FOREIGN KEY ("github_account_id") REFERENCES "public"."github_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_repository_language" ADD CONSTRAINT "github_repository_language_github_repository_id_github_repository_id_fk" FOREIGN KEY ("github_repository_id") REFERENCES "public"."github_repository"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "github_commit_repo_sha_idx" ON "github_commit" USING btree ("github_repository_id","sha");--> statement-breakpoint
CREATE INDEX "github_commit_repo_authored_at_idx" ON "github_commit" USING btree ("github_repository_id","authored_at");--> statement-breakpoint
CREATE UNIQUE INDEX "github_repository_account_repo_idx" ON "github_repository" USING btree ("github_account_id","github_repo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "github_repository_language_repo_lang_idx" ON "github_repository_language" USING btree ("github_repository_id","language");