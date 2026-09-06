CREATE TYPE "public"."assessment_repository_status" AS ENUM('provisioned', 'collaborator_accepted', 'frozen', 'archived');--> statement-breakpoint
CREATE TYPE "public"."assessment_status" AS ENUM('invited', 'accepted', 'in_progress', 'submitted', 'completed', 'declined', 'expired', 'cancelled');--> statement-breakpoint
CREATE TABLE "assessment" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"lead_id" text NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"brief_id" text NOT NULL,
	"brief_version" integer NOT NULL,
	"status" "assessment_status" DEFAULT 'invited' NOT NULL,
	"disclosure_version" integer,
	"due_at" timestamp,
	"invited_at" timestamp DEFAULT now() NOT NULL,
	"accepted_at" timestamp,
	"started_at" timestamp,
	"submitted_at" timestamp,
	"completed_at" timestamp,
	"closed_at" timestamp,
	"submission_pull_request_number" integer,
	"provisioning_error" text,
	"issued_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_repository" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"installation_id" text NOT NULL,
	"github_repo_id" text NOT NULL,
	"full_name" text NOT NULL,
	"html_url" text NOT NULL,
	"default_branch" text NOT NULL,
	"candidate_github_login" text NOT NULL,
	"baseline_sha" text,
	"status" "assessment_repository_status" DEFAULT 'provisioned' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_repository_assessment_id_unique" UNIQUE("assessment_id"),
	CONSTRAINT "assessment_repository_github_repo_id_unique" UNIQUE("github_repo_id")
);
--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_lead_id_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."lead"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_brief_id_assessment_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "public"."assessment_brief"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_issued_by_user_id_user_id_fk" FOREIGN KEY ("issued_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_repository" ADD CONSTRAINT "assessment_repository_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_repository" ADD CONSTRAINT "assessment_repository_installation_id_github_app_installation_id_fk" FOREIGN KEY ("installation_id") REFERENCES "public"."github_app_installation"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_org_status_idx" ON "assessment" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "assessment_candidate_idx" ON "assessment" USING btree ("candidate_profile_id");--> statement-breakpoint
CREATE INDEX "assessment_lead_idx" ON "assessment" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "assessment_due_status_idx" ON "assessment" USING btree ("status","due_at");