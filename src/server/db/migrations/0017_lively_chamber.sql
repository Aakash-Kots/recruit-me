CREATE TYPE "public"."github_account_type" AS ENUM('user', 'organization');--> statement-breakpoint
CREATE TYPE "public"."github_installation_status" AS ENUM('active', 'suspended', 'removed');--> statement-breakpoint
CREATE TYPE "public"."webhook_delivery_status" AS ENUM('pending', 'processed', 'ignored', 'failed');--> statement-breakpoint
CREATE TYPE "public"."webhook_provider" AS ENUM('github', 'cal_com');--> statement-breakpoint
CREATE TABLE "github_app_installation" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"installation_id" text NOT NULL,
	"account_login" text NOT NULL,
	"account_type" "github_account_type" NOT NULL,
	"status" "github_installation_status" DEFAULT 'active' NOT NULL,
	"granted_permissions" jsonb NOT NULL,
	"connected_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "github_app_installation_organization_id_unique" UNIQUE("organization_id"),
	CONSTRAINT "github_app_installation_installation_id_unique" UNIQUE("installation_id")
);
--> statement-breakpoint
CREATE TABLE "webhook_delivery" (
	"id" text PRIMARY KEY NOT NULL,
	"provider" "webhook_provider" NOT NULL,
	"delivery_id" text NOT NULL,
	"event" text NOT NULL,
	"action" text,
	"installation_id" text,
	"repository_github_id" text,
	"payload" jsonb NOT NULL,
	"status" "webhook_delivery_status" DEFAULT 'pending' NOT NULL,
	"error" text,
	"received_at" timestamp DEFAULT now() NOT NULL,
	"processed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "github_app_installation" ADD CONSTRAINT "github_app_installation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_app_installation" ADD CONSTRAINT "github_app_installation_connected_by_user_id_user_id_fk" FOREIGN KEY ("connected_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_delivery_provider_delivery_idx" ON "webhook_delivery" USING btree ("provider","delivery_id");--> statement-breakpoint
CREATE INDEX "webhook_delivery_status_received_idx" ON "webhook_delivery" USING btree ("status","received_at");--> statement-breakpoint
CREATE INDEX "webhook_delivery_repo_idx" ON "webhook_delivery" USING btree ("repository_github_id");