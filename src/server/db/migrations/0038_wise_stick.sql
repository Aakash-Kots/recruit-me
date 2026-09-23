ALTER TYPE "public"."pipeline_role" RENAME TO "role_category";--> statement-breakpoint
ALTER TYPE "public"."pipeline_stage_kind" RENAME TO "role_stage_kind";--> statement-breakpoint
ALTER TYPE "public"."pipeline_status" RENAME TO "role_status";--> statement-breakpoint
ALTER TABLE "pipeline" RENAME TO "role";--> statement-breakpoint
ALTER TABLE "pipeline_stage" RENAME TO "role_stage";--> statement-breakpoint
ALTER TABLE "lead" RENAME COLUMN "pipeline_id" TO "role_id";--> statement-breakpoint
ALTER TABLE "role" RENAME COLUMN "role" TO "category";--> statement-breakpoint
ALTER TABLE "role_stage" RENAME COLUMN "pipeline_id" TO "role_id";--> statement-breakpoint
ALTER TABLE "lead" DROP CONSTRAINT "lead_pipeline_id_pipeline_id_fk";
--> statement-breakpoint
ALTER TABLE "lead" DROP CONSTRAINT "lead_current_stage_id_pipeline_stage_id_fk";
--> statement-breakpoint
ALTER TABLE "lead_stage_transition" DROP CONSTRAINT "lead_stage_transition_from_stage_id_pipeline_stage_id_fk";
--> statement-breakpoint
ALTER TABLE "lead_stage_transition" DROP CONSTRAINT "lead_stage_transition_to_stage_id_pipeline_stage_id_fk";
--> statement-breakpoint
ALTER TABLE "role" DROP CONSTRAINT "pipeline_organization_id_organization_id_fk";
--> statement-breakpoint
ALTER TABLE "role" DROP CONSTRAINT "pipeline_created_by_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "role_stage" DROP CONSTRAINT "pipeline_stage_pipeline_id_pipeline_id_fk";
--> statement-breakpoint
DROP INDEX "lead_pipeline_candidate_idx";--> statement-breakpoint
DROP INDEX "lead_pipeline_stage_idx";--> statement-breakpoint
DROP INDEX "pipeline_org_idx";--> statement-breakpoint
DROP INDEX "pipeline_stage_position_idx";--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_current_stage_id_role_stage_id_fk" FOREIGN KEY ("current_stage_id") REFERENCES "public"."role_stage"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_stage_transition" ADD CONSTRAINT "lead_stage_transition_from_stage_id_role_stage_id_fk" FOREIGN KEY ("from_stage_id") REFERENCES "public"."role_stage"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_stage_transition" ADD CONSTRAINT "lead_stage_transition_to_stage_id_role_stage_id_fk" FOREIGN KEY ("to_stage_id") REFERENCES "public"."role_stage"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_stage" ADD CONSTRAINT "role_stage_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_role_candidate_idx" ON "lead" USING btree ("role_id","candidate_profile_id");--> statement-breakpoint
CREATE INDEX "lead_role_stage_idx" ON "lead" USING btree ("role_id","current_stage_id");--> statement-breakpoint
CREATE INDEX "role_org_idx" ON "role" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "role_stage_position_idx" ON "role_stage" USING btree ("role_id","position");