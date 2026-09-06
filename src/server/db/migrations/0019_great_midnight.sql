CREATE TYPE "public"."cal_unmatched_reason" AS ENUM('ref_missing', 'ref_unknown', 'invite_revoked', 'lead_deleted');--> statement-breakpoint
CREATE TYPE "public"."call_booking_source" AS ENUM('manual', 'cal_com');--> statement-breakpoint
CREATE TYPE "public"."integration_provider" AS ENUM('cal_com');--> statement-breakpoint
CREATE TYPE "public"."integration_status" AS ENUM('pending_verification', 'active', 'invalid_credentials', 'disabled');--> statement-breakpoint
ALTER TYPE "public"."call_status" ADD VALUE 'rescheduled' BEFORE 'completed';--> statement-breakpoint
CREATE TABLE "cal_unmatched_booking" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"webhook_delivery_id" text,
	"external_booking_uid" text NOT NULL,
	"trigger_event" text NOT NULL,
	"unmatched_reason" "cal_unmatched_reason" NOT NULL,
	"attendee_name" text,
	"attendee_email" text,
	"starts_at" timestamp NOT NULL,
	"duration_minutes" integer NOT NULL,
	"meeting_url" text,
	"payload" jsonb NOT NULL,
	"resolved_call_id" text,
	"resolved_by_user_id" text,
	"received_at" timestamp DEFAULT now() NOT NULL,
	"dismissed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "call_booking_invite" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"lead_id" text NOT NULL,
	"token" text NOT NULL,
	"call_link_id" text,
	"kind" "call_kind" NOT NULL,
	"booking_url" text NOT NULL,
	"booking_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp NOT NULL,
	"revoked_at" timestamp,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "call_booking_invite_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "organization_integration" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"provider" "integration_provider" NOT NULL,
	"status" "integration_status" DEFAULT 'pending_verification' NOT NULL,
	"endpoint_token" text NOT NULL,
	"sealed_api_key" text NOT NULL,
	"sealed_webhook_secret" text NOT NULL,
	"external_account_label" text,
	"last_verified_at" timestamp,
	"connected_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "organization_integration_endpoint_token_unique" UNIQUE("endpoint_token")
);
--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "booking_source" "call_booking_source";--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "booking_invite_id" text;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "external_booking_uid" text;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "booked_at" timestamp;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "cancelled_at" timestamp;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "meeting_ended_at" timestamp;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "rescheduled_from_call_id" text;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "last_synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "organization_call_link" ADD COLUMN "booking_field_verified_at" timestamp;--> statement-breakpoint
ALTER TABLE "cal_unmatched_booking" ADD CONSTRAINT "cal_unmatched_booking_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cal_unmatched_booking" ADD CONSTRAINT "cal_unmatched_booking_webhook_delivery_id_webhook_delivery_id_fk" FOREIGN KEY ("webhook_delivery_id") REFERENCES "public"."webhook_delivery"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cal_unmatched_booking" ADD CONSTRAINT "cal_unmatched_booking_resolved_call_id_call_id_fk" FOREIGN KEY ("resolved_call_id") REFERENCES "public"."call"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cal_unmatched_booking" ADD CONSTRAINT "cal_unmatched_booking_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_booking_invite" ADD CONSTRAINT "call_booking_invite_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_booking_invite" ADD CONSTRAINT "call_booking_invite_lead_id_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."lead"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_booking_invite" ADD CONSTRAINT "call_booking_invite_call_link_id_organization_call_link_id_fk" FOREIGN KEY ("call_link_id") REFERENCES "public"."organization_call_link"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_booking_invite" ADD CONSTRAINT "call_booking_invite_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_integration" ADD CONSTRAINT "organization_integration_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_integration" ADD CONSTRAINT "organization_integration_connected_by_user_id_user_id_fk" FOREIGN KEY ("connected_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cal_unmatched_booking_org_received_idx" ON "cal_unmatched_booking" USING btree ("organization_id","received_at");--> statement-breakpoint
CREATE INDEX "cal_unmatched_booking_uid_idx" ON "cal_unmatched_booking" USING btree ("external_booking_uid");--> statement-breakpoint
CREATE INDEX "call_booking_invite_lead_idx" ON "call_booking_invite" USING btree ("lead_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_integration_org_provider_idx" ON "organization_integration" USING btree ("organization_id","provider");--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_booking_invite_id_call_booking_invite_id_fk" FOREIGN KEY ("booking_invite_id") REFERENCES "public"."call_booking_invite"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_rescheduled_from_call_id_call_id_fk" FOREIGN KEY ("rescheduled_from_call_id") REFERENCES "public"."call"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "call_org_external_booking_idx" ON "call" USING btree ("organization_id","external_booking_uid") WHERE external_booking_uid is not null;