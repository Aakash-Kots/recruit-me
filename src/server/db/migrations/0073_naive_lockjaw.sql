CREATE TYPE "public"."user_primary_intent" AS ENUM('hiring', 'assessment');--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "primary_intent" "user_primary_intent";--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "onboarding_tour_dismissed_at" timestamp;