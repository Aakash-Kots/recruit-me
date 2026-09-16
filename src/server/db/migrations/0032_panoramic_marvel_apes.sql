CREATE TYPE "public"."assessment_invitation_resolution" AS ENUM('lead');--> statement-breakpoint
CREATE TABLE "assessment_invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"recipient_email" text NOT NULL,
	"resolution" "assessment_invitation_resolution" NOT NULL,
	"time_zone" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_invitation_assessment_id_unique" UNIQUE("assessment_id")
);
--> statement-breakpoint
ALTER TABLE "assessment_invitation" ADD CONSTRAINT "assessment_invitation_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_invitation" ADD CONSTRAINT "assessment_invitation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_open_brief_candidate_idx" ON "assessment" USING btree ("candidate_profile_id","brief_id") WHERE status in ('invited', 'accepted', 'in_progress', 'submitted') and invited_at >= timestamp '2026-09-15 00:00:00';--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_open_due_at_check" CHECK ("assessment"."status" not in ('accepted', 'in_progress') or "assessment"."due_at" is not null);