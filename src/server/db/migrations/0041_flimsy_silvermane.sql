ALTER TYPE "public"."code_edit_origin" ADD VALUE 'agent_shell';--> statement-breakpoint
ALTER TYPE "public"."code_edit_origin" ADD VALUE 'human';--> statement-breakpoint
ALTER TABLE "assessment_worktree" ADD COLUMN "base_branch_name" text;--> statement-breakpoint
ALTER TABLE "assessment_worktree" ADD COLUMN "merge_base_sha" text;--> statement-breakpoint
ALTER TABLE "assessment_worktree" ADD COLUMN "head_sha" text;--> statement-breakpoint
ALTER TABLE "assessment_worktree" ADD COLUMN "git_worktree_key" text;--> statement-breakpoint
ALTER TABLE "assessment_worktree" ADD COLUMN "last_snapshot_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_worktree_git_key_idx" ON "assessment_worktree" USING btree ("assessment_id","git_worktree_key") WHERE git_worktree_key is not null;