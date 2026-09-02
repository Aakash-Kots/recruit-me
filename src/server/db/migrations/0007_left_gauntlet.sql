CREATE TYPE "public"."claim_verdict" AS ENUM('corroborated', 'partially_corroborated', 'unsupported', 'contradicted', 'not_verifiable');--> statement-breakpoint
CREATE TABLE "claim_evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"profile_claim_id" text NOT NULL,
	"verdict" "claim_verdict" NOT NULL,
	"confidence" real NOT NULL,
	"rationale" text NOT NULL,
	"evidence_snapshot" jsonb NOT NULL,
	"cited_repository_ids" text[] DEFAULT '{}' NOT NULL,
	"cited_commit_ids" text[] DEFAULT '{}' NOT NULL,
	"adjudicated_at" timestamp DEFAULT now() NOT NULL,
	"evidence_version" integer NOT NULL,
	"model_id" text NOT NULL,
	"provider_slug" text
);
--> statement-breakpoint
ALTER TABLE "github_account" ADD COLUMN "repository_list_truncated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "github_repository" ADD COLUMN "commit_history_truncated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "claim_evidence" ADD CONSTRAINT "claim_evidence_profile_claim_id_profile_claim_id_fk" FOREIGN KEY ("profile_claim_id") REFERENCES "public"."profile_claim"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "claim_evidence_claim_version_idx" ON "claim_evidence" USING btree ("profile_claim_id","evidence_version");--> statement-breakpoint
CREATE INDEX "claim_evidence_verdict_idx" ON "claim_evidence" USING btree ("verdict");