CREATE TYPE "public"."code_task_type" AS ENUM('greenfield', 'extend_codebase', 'bug_fix', 'refactor', 'performance', 'general');--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "code_task_type" "code_task_type";--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "code_task_reference" jsonb;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "code_task_type" "code_task_type";--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "code_task_reference" jsonb;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_kind_code_task_check" CHECK ("assessment"."kind" = 'code' or ("assessment"."code_task_type" is null and "assessment"."code_task_reference" is null));--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_kind_code_task_check" CHECK ("role_assessment"."kind" = 'code' or ("role_assessment"."code_task_type" is null and "role_assessment"."code_task_reference" is null));