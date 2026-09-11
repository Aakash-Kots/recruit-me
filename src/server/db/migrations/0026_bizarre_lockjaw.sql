CREATE TYPE "public"."agent_credential_status" AS ENUM('active', 'revoked', 'invalid');--> statement-breakpoint
CREATE TYPE "public"."agent_provider" AS ENUM('claude_code');--> statement-breakpoint
CREATE TABLE "candidate_agent_credential" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_profile_id" text NOT NULL,
	"provider" "agent_provider" NOT NULL,
	"encrypted_token" text,
	"token_hint" text,
	"status" "agent_credential_status" DEFAULT 'active' NOT NULL,
	"connected_at" timestamp DEFAULT now() NOT NULL,
	"last_verified_at" timestamp,
	"revoked_at" timestamp,
	"invalidated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "candidate_agent_credential" ADD CONSTRAINT "candidate_agent_credential_candidate_profile_id_candidate_profile_id_fk" FOREIGN KEY ("candidate_profile_id") REFERENCES "public"."candidate_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_agent_credential_profile_provider_idx" ON "candidate_agent_credential" USING btree ("candidate_profile_id","provider");