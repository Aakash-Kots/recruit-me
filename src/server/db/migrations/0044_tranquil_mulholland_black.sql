CREATE TYPE "public"."copilot_action_kind" AS ENUM('move_lead_stage', 'set_lead_status', 'add_lead_note', 'create_role', 'shortlist_candidate', 'issue_assessment');--> statement-breakpoint
CREATE TYPE "public"."copilot_action_status" AS ENUM('pending', 'confirmed', 'dismissed', 'failed');--> statement-breakpoint
ALTER TYPE "public"."lead_source" ADD VALUE 'copilot';--> statement-breakpoint
CREATE TABLE "copilot_action" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"message_id" text NOT NULL,
	"call_id" text NOT NULL,
	"kind" "copilot_action_kind" NOT NULL,
	"status" "copilot_action_status" DEFAULT 'pending' NOT NULL,
	"input" jsonb NOT NULL,
	"preview" jsonb NOT NULL,
	"outcome" jsonb,
	"error_code" text,
	"error_message" text,
	"proposed_by_user_id" text NOT NULL,
	"decided_by_user_id" text,
	"proposed_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"decided_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "copilot_action" ADD CONSTRAINT "copilot_action_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copilot_action" ADD CONSTRAINT "copilot_action_thread_id_copilot_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."copilot_thread"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copilot_action" ADD CONSTRAINT "copilot_action_message_id_copilot_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."copilot_message"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copilot_action" ADD CONSTRAINT "copilot_action_proposed_by_user_id_user_id_fk" FOREIGN KEY ("proposed_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copilot_action" ADD CONSTRAINT "copilot_action_decided_by_user_id_user_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "copilot_action_thread_idx" ON "copilot_action" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "copilot_action_org_proposed_idx" ON "copilot_action" USING btree ("organization_id","proposed_at");