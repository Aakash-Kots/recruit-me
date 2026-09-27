CREATE TABLE "role_assessment" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"role_id" text NOT NULL,
	"brief_id" text NOT NULL,
	"position" integer NOT NULL,
	"expected_hours" integer DEFAULT 4 NOT NULL,
	"deadline_days" integer DEFAULT 7 NOT NULL,
	"environment" "assessment_environment" DEFAULT 'local' NOT NULL,
	"format" "assessment_format" DEFAULT 'take_home' NOT NULL,
	"time_limit_minutes" integer,
	"start_window_hours" integer,
	"enabled_evals" "assessment_eval"[] DEFAULT '{"code_quality","ai_collaboration","engineering_process","runnability"}' NOT NULL,
	"archived_at" timestamp,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "role_assessment_timed_time_limit_check" CHECK ("role_assessment"."format" <> 'timed' or "role_assessment"."time_limit_minutes" is not null)
);
--> statement-breakpoint
ALTER TABLE "copilot_action" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."copilot_action_kind";--> statement-breakpoint
CREATE TYPE "public"."copilot_action_kind" AS ENUM('set_lead_status', 'add_lead_note', 'create_role', 'shortlist_candidate', 'issue_assessment', 'update_role', 'cancel_assessment', 'complete_assessment', 'create_brief', 'update_brief', 'add_role_assessment', 'remove_role_assessment', 'update_role_assessment');--> statement-breakpoint
ALTER TABLE "copilot_action" ALTER COLUMN "kind" SET DATA TYPE "public"."copilot_action_kind" USING "kind"::"public"."copilot_action_kind";--> statement-breakpoint
ALTER TABLE "assessment_brief" ALTER COLUMN "expected_hours" SET DEFAULT 4;--> statement-breakpoint
ALTER TABLE "assessment_brief" ALTER COLUMN "deadline_days" SET DEFAULT 7;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "role_assessment_id" text;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_brief_id_assessment_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "public"."assessment_brief"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assessment" ADD CONSTRAINT "role_assessment_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "role_assessment_role_brief_idx" ON "role_assessment" USING btree ("role_id","brief_id");--> statement-breakpoint
CREATE INDEX "role_assessment_brief_idx" ON "role_assessment" USING btree ("brief_id");--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_role_assessment_id_role_assessment_id_fk" FOREIGN KEY ("role_assessment_id") REFERENCES "public"."role_assessment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_role_assessment_idx" ON "assessment" USING btree ("role_assessment_id");