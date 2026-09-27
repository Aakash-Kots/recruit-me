CREATE TABLE "role_brief" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"role_id" text NOT NULL,
	"brief_id" text NOT NULL,
	"position" integer NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lead_stage_transition" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "role_stage" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "lead_stage_transition" CASCADE;--> statement-breakpoint
DROP TABLE "role_stage" CASCADE;--> statement-breakpoint
ALTER TABLE "lead" DROP CONSTRAINT IF EXISTS "lead_current_stage_id_role_stage_id_fk";
--> statement-breakpoint
ALTER TABLE "copilot_action" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."copilot_action_kind";--> statement-breakpoint
CREATE TYPE "public"."copilot_action_kind" AS ENUM('set_lead_status', 'add_lead_note', 'create_role', 'shortlist_candidate', 'issue_assessment', 'update_role', 'cancel_assessment', 'complete_assessment');--> statement-breakpoint
ALTER TABLE "copilot_action" ALTER COLUMN "kind" SET DATA TYPE "public"."copilot_action_kind" USING "kind"::"public"."copilot_action_kind";--> statement-breakpoint
DROP INDEX "lead_role_stage_idx";--> statement-breakpoint
ALTER TABLE "role_brief" ADD CONSTRAINT "role_brief_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_brief" ADD CONSTRAINT "role_brief_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_brief" ADD CONSTRAINT "role_brief_brief_id_assessment_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "public"."assessment_brief"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_brief" ADD CONSTRAINT "role_brief_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "role_brief_role_brief_idx" ON "role_brief" USING btree ("role_id","brief_id");--> statement-breakpoint
CREATE INDEX "role_brief_brief_idx" ON "role_brief" USING btree ("brief_id");--> statement-breakpoint
ALTER TABLE "lead" DROP COLUMN "current_stage_id";--> statement-breakpoint
DROP TYPE "public"."role_stage_kind";