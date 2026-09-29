CREATE TYPE "public"."workspace_mcp_tool_call_status" AS ENUM('ok', 'error', 'rate_limited');--> statement-breakpoint
CREATE TABLE "workspace_mcp_tool_call" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text,
	"client_id" text NOT NULL,
	"tool_name" text NOT NULL,
	"subject_ids" jsonb NOT NULL,
	"status" "workspace_mcp_tool_call_status" NOT NULL,
	"error_code" text,
	"result_chars" integer NOT NULL,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_mcp_tool_call" ADD CONSTRAINT "workspace_mcp_tool_call_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_mcp_tool_call" ADD CONSTRAINT "workspace_mcp_tool_call_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_mcp_tool_call_org_created_idx" ON "workspace_mcp_tool_call" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "workspace_mcp_tool_call_user_client_idx" ON "workspace_mcp_tool_call" USING btree ("user_id","client_id");