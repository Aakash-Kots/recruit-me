CREATE TYPE "public"."assessment_brief_status" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
CREATE TABLE "assessment_brief" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"expected_hours" integer NOT NULL,
	"deadline_days" integer NOT NULL,
	"stack_tags" text[] DEFAULT '{}' NOT NULL,
	"template_repository_full_name" text,
	"status" "assessment_brief_status" DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"first_issued_at" timestamp,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_rubric_criterion" (
	"id" text PRIMARY KEY NOT NULL,
	"brief_id" text NOT NULL,
	"brief_version" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"weight" integer NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_brief" ADD CONSTRAINT "assessment_brief_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_brief" ADD CONSTRAINT "assessment_brief_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_rubric_criterion" ADD CONSTRAINT "assessment_rubric_criterion_brief_id_assessment_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "public"."assessment_brief"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_brief_org_status_idx" ON "assessment_brief" USING btree ("organization_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_rubric_criterion_brief_version_position_idx" ON "assessment_rubric_criterion" USING btree ("brief_id","brief_version","position");