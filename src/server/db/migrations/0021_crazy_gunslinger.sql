CREATE TYPE "public"."check_run_conclusion" AS ENUM('success', 'failure', 'neutral', 'cancelled', 'timed_out', 'action_required', 'skipped', 'stale');--> statement-breakpoint
CREATE TYPE "public"."check_run_status" AS ENUM('queued', 'in_progress', 'completed');--> statement-breakpoint
CREATE TYPE "public"."pull_request_review_state" AS ENUM('approved', 'changes_requested', 'commented', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."pull_request_state" AS ENUM('open', 'closed', 'merged');--> statement-breakpoint
CREATE TABLE "assessment_check_run" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_repository_id" text NOT NULL,
	"github_check_run_id" text NOT NULL,
	"head_sha" text NOT NULL,
	"name" text NOT NULL,
	"status" "check_run_status" NOT NULL,
	"conclusion" "check_run_conclusion",
	"started_at" timestamp,
	"completed_at" timestamp,
	"html_url" text
);
--> statement-breakpoint
CREATE TABLE "assessment_commit" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_repository_id" text NOT NULL,
	"sha" text NOT NULL,
	"message" text NOT NULL,
	"authored_at" timestamp NOT NULL,
	"committed_at" timestamp NOT NULL,
	"additions" integer DEFAULT 0 NOT NULL,
	"deletions" integer DEFAULT 0 NOT NULL,
	"changed_file_count" integer,
	"is_candidate_authored" boolean DEFAULT false NOT NULL,
	"is_baseline" boolean DEFAULT false NOT NULL,
	"is_merge_commit" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_human_review" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"reviewer_user_id" text NOT NULL,
	"criterion_id" text NOT NULL,
	"score" integer NOT NULL,
	"comment" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_pull_request" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_repository_id" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"state" "pull_request_state" NOT NULL,
	"is_draft" boolean DEFAULT false NOT NULL,
	"head_sha" text NOT NULL,
	"head_ref" text NOT NULL,
	"additions" integer DEFAULT 0 NOT NULL,
	"deletions" integer DEFAULT 0 NOT NULL,
	"changed_file_count" integer DEFAULT 0 NOT NULL,
	"commit_count" integer DEFAULT 0 NOT NULL,
	"opened_at" timestamp NOT NULL,
	"merged_at" timestamp,
	"closed_at" timestamp,
	"github_updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_pull_request_review" (
	"id" text PRIMARY KEY NOT NULL,
	"pull_request_id" text NOT NULL,
	"github_review_id" text NOT NULL,
	"reviewer_login" text NOT NULL,
	"state" "pull_request_review_state" NOT NULL,
	"body" text,
	"submitted_at" timestamp NOT NULL,
	CONSTRAINT "assessment_pull_request_review_github_review_id_unique" UNIQUE("github_review_id")
);
--> statement-breakpoint
ALTER TABLE "assessment_check_run" ADD CONSTRAINT "assessment_check_run_assessment_repository_id_assessment_repository_id_fk" FOREIGN KEY ("assessment_repository_id") REFERENCES "public"."assessment_repository"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_commit" ADD CONSTRAINT "assessment_commit_assessment_repository_id_assessment_repository_id_fk" FOREIGN KEY ("assessment_repository_id") REFERENCES "public"."assessment_repository"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_human_review" ADD CONSTRAINT "assessment_human_review_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_human_review" ADD CONSTRAINT "assessment_human_review_reviewer_user_id_user_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_human_review" ADD CONSTRAINT "assessment_human_review_criterion_id_assessment_rubric_criterion_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."assessment_rubric_criterion"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_pull_request" ADD CONSTRAINT "assessment_pull_request_assessment_repository_id_assessment_repository_id_fk" FOREIGN KEY ("assessment_repository_id") REFERENCES "public"."assessment_repository"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_pull_request_review" ADD CONSTRAINT "assessment_pull_request_review_pull_request_id_assessment_pull_request_id_fk" FOREIGN KEY ("pull_request_id") REFERENCES "public"."assessment_pull_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_check_run_repo_run_idx" ON "assessment_check_run" USING btree ("assessment_repository_id","github_check_run_id");--> statement-breakpoint
CREATE INDEX "assessment_check_run_repo_head_sha_idx" ON "assessment_check_run" USING btree ("assessment_repository_id","head_sha");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_commit_repo_sha_idx" ON "assessment_commit" USING btree ("assessment_repository_id","sha");--> statement-breakpoint
CREATE INDEX "assessment_commit_repo_committed_at_idx" ON "assessment_commit" USING btree ("assessment_repository_id","committed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_human_review_assessment_reviewer_criterion_idx" ON "assessment_human_review" USING btree ("assessment_id","reviewer_user_id","criterion_id");--> statement-breakpoint
CREATE INDEX "assessment_human_review_assessment_idx" ON "assessment_human_review" USING btree ("assessment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_pull_request_repo_number_idx" ON "assessment_pull_request" USING btree ("assessment_repository_id","number");--> statement-breakpoint
CREATE INDEX "assessment_pull_request_review_pr_idx" ON "assessment_pull_request_review" USING btree ("pull_request_id");