CREATE TYPE "public"."worktree_status" AS ENUM('active', 'deleted');--> statement-breakpoint
CREATE TABLE "assessment_worktree" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"branch_name" text NOT NULL,
	"path" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"status" "worktree_status" DEFAULT 'active' NOT NULL,
	"created_from_sha" text,
	"deleted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_worktree" ADD CONSTRAINT "assessment_worktree_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_worktree_slug_idx" ON "assessment_worktree" USING btree ("assessment_id","slug");