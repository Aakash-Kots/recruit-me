ALTER TYPE "public"."lead_source" RENAME TO "role_candidate_source";--> statement-breakpoint
ALTER TYPE "public"."lead_status" RENAME TO "role_candidate_status";--> statement-breakpoint
ALTER TYPE "public"."role_candidate_source" ADD VALUE 'invite';--> statement-breakpoint
ALTER TABLE "lead" RENAME TO "role_candidate";--> statement-breakpoint
ALTER TABLE "lead_note" RENAME TO "role_candidate_note";--> statement-breakpoint
ALTER TABLE "assessment" RENAME COLUMN "lead_id" TO "role_candidate_id";--> statement-breakpoint
ALTER TABLE "role_candidate_note" RENAME COLUMN "lead_id" TO "role_candidate_id";--> statement-breakpoint
ALTER TABLE "assessment" DROP CONSTRAINT "assessment_lead_id_lead_id_fk";
--> statement-breakpoint
ALTER TABLE "role_candidate" DROP CONSTRAINT "lead_organization_id_organization_id_fk";
--> statement-breakpoint
ALTER TABLE "role_candidate" DROP CONSTRAINT "lead_role_id_role_id_fk";
--> statement-breakpoint
ALTER TABLE "role_candidate" DROP CONSTRAINT "lead_candidate_profile_id_candidate_profile_id_fk";
--> statement-breakpoint
ALTER TABLE "role_candidate" DROP CONSTRAINT "lead_owner_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "role_candidate" DROP CONSTRAINT "lead_created_by_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "role_candidate_note" DROP CONSTRAINT "lead_note_lead_id_lead_id_fk";
--> statement-breakpoint
ALTER TABLE "role_candidate_note" DROP CONSTRAINT "lead_note_author_user_id_user_id_fk";
--> statement-breakpoint
ALTER TYPE "public"."assessment_invitation_resolution" RENAME VALUE 'lead' TO 'role_candidate';--> statement-breakpoint
ALTER TYPE "public"."assessment_invitation_resolution" ADD VALUE 'email_user';--> statement-breakpoint
ALTER TYPE "public"."assessment_invitation_resolution" ADD VALUE 'email_guest';--> statement-breakpoint
ALTER TYPE "public"."copilot_action_kind" RENAME VALUE 'set_lead_status' TO 'set_role_candidate_status';--> statement-breakpoint
ALTER TYPE "public"."copilot_action_kind" RENAME VALUE 'add_lead_note' TO 'add_role_candidate_note';--> statement-breakpoint
UPDATE "copilot_action" SET "input" = replace(replace(replace("input"::text, '"leadId"', '"roleCandidateId"'), '"set_lead_status"', '"set_role_candidate_status"'), '"add_lead_note"', '"add_role_candidate_note"')::jsonb;--> statement-breakpoint
UPDATE "copilot_action" SET "preview" = replace(replace(replace("preview"::text, '"leadId"', '"roleCandidateId"'), '"set_lead_status"', '"set_role_candidate_status"'), '"add_lead_note"', '"add_role_candidate_note"')::jsonb;--> statement-breakpoint
UPDATE "copilot_action" SET "outcome" = replace(replace(replace("outcome"::text, '"leadId"', '"roleCandidateId"'), '"set_lead_status"', '"set_role_candidate_status"'), '"add_lead_note"', '"add_role_candidate_note"')::jsonb WHERE "outcome" IS NOT NULL;--> statement-breakpoint
DROP INDEX "assessment_lead_idx";--> statement-breakpoint
DROP INDEX "lead_role_candidate_idx";--> statement-breakpoint
DROP INDEX "lead_org_status_idx";--> statement-breakpoint
DROP INDEX "lead_candidate_idx";--> statement-breakpoint
DROP INDEX "lead_note_lead_idx";--> statement-breakpoint
ALTER TABLE "assessment_invitation" ADD COLUMN "current_link_identifier" text;--> statement-breakpoint
ALTER TABLE "assessment_invitation" ADD COLUMN "send_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_invitation" ADD COLUMN "first_sent_at" timestamp;--> statement-breakpoint
ALTER TABLE "assessment_invitation" ADD COLUMN "last_sent_at" timestamp;--> statement-breakpoint
ALTER TABLE "assessment_invitation" ADD COLUMN "first_opened_at" timestamp;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_role_candidate_id_role_candidate_id_fk" FOREIGN KEY ("role_candidate_id") REFERENCES "public"."role_candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_candidate" ADD CONSTRAINT "role_candidate_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_candidate" ADD CONSTRAINT "role_candidate_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_candidate" ADD CONSTRAINT "role_candidate_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_candidate" ADD CONSTRAINT "role_candidate_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_candidate" ADD CONSTRAINT "role_candidate_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_candidate_note" ADD CONSTRAINT "role_candidate_note_role_candidate_id_role_candidate_id_fk" FOREIGN KEY ("role_candidate_id") REFERENCES "public"."role_candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_candidate_note" ADD CONSTRAINT "role_candidate_note_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_role_candidate_idx" ON "assessment" USING btree ("role_candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "role_candidate_role_profile_idx" ON "role_candidate" USING btree ("role_id","candidate_profile_id");--> statement-breakpoint
CREATE INDEX "role_candidate_org_status_idx" ON "role_candidate" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "role_candidate_profile_idx" ON "role_candidate" USING btree ("candidate_profile_id");--> statement-breakpoint
CREATE INDEX "role_candidate_note_role_candidate_idx" ON "role_candidate_note" USING btree ("role_candidate_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");