CREATE TYPE "public"."assessment_kind" AS ENUM('code', 'simulation');--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "environment" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assessment" ALTER COLUMN "environment" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "environment" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "role_assessment" ALTER COLUMN "environment" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "kind" "assessment_kind" DEFAULT 'code' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "exercises" jsonb;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "kind" "assessment_kind" DEFAULT 'code' NOT NULL;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD COLUMN "exercises" jsonb;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_kind_environment_check" CHECK (("assessment"."kind" = 'code') = ("assessment"."environment" is not null));--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_kind_exercises_check" CHECK (("assessment"."kind" = 'simulation') = ("assessment"."exercises" is not null));--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_simulation_timed_check" CHECK ("assessment"."kind" <> 'simulation' or "assessment"."format" = 'timed');--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_kind_environment_check" CHECK (("role_assessment"."kind" = 'code') = ("role_assessment"."environment" is not null));--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_kind_exercises_check" CHECK (("role_assessment"."kind" = 'simulation') = ("role_assessment"."exercises" is not null));--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_simulation_timed_check" CHECK ("role_assessment"."kind" <> 'simulation' or "role_assessment"."format" = 'timed');