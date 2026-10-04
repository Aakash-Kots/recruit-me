CREATE TABLE "capture_body" (
	"scope_id" text NOT NULL,
	"sha256" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "capture_body_scope_id_sha256_pk" PRIMARY KEY("scope_id","sha256"),
	CONSTRAINT "capture_body_sha256_check" CHECK ("capture_body"."sha256" = encode(sha256(convert_to("capture_body"."content", 'UTF8')), 'hex'))
);
--> statement-breakpoint
ALTER TABLE "capture_event" DROP CONSTRAINT "capture_event_blob_pair_check";--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "prompt_sha256" text NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "final_reply_sha256" text;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD COLUMN "plan_sha256" text;--> statement-breakpoint
ALTER TABLE "capture_event" ADD COLUMN "body_refs" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "code_change" ADD COLUMN "patch_sha256" text NOT NULL;--> statement-breakpoint
ALTER TABLE "code_change" ADD COLUMN "proposed_patch_sha256" text;--> statement-breakpoint
ALTER TABLE "capture_body" ADD CONSTRAINT "capture_body_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD CONSTRAINT "agent_turn_prompt_body_fk" FOREIGN KEY ("scope_id","prompt_sha256") REFERENCES "public"."capture_body"("scope_id","sha256") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD CONSTRAINT "agent_turn_final_reply_body_fk" FOREIGN KEY ("scope_id","final_reply_sha256") REFERENCES "public"."capture_body"("scope_id","sha256") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_turn" ADD CONSTRAINT "agent_turn_plan_body_fk" FOREIGN KEY ("scope_id","plan_sha256") REFERENCES "public"."capture_body"("scope_id","sha256") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_change" ADD CONSTRAINT "code_change_patch_body_fk" FOREIGN KEY ("scope_id","patch_sha256") REFERENCES "public"."capture_body"("scope_id","sha256") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_change" ADD CONSTRAINT "code_change_proposed_patch_body_fk" FOREIGN KEY ("scope_id","proposed_patch_sha256") REFERENCES "public"."capture_body"("scope_id","sha256") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_turn" DROP COLUMN "prompt_text";--> statement-breakpoint
ALTER TABLE "agent_turn" DROP COLUMN "final_reply";--> statement-breakpoint
ALTER TABLE "agent_turn" DROP COLUMN "plan_text";--> statement-breakpoint
ALTER TABLE "capture_event" DROP COLUMN "blob_key";--> statement-breakpoint
ALTER TABLE "capture_event" DROP COLUMN "blob_sha256";--> statement-breakpoint
ALTER TABLE "code_change" DROP COLUMN "patch";--> statement-breakpoint
ALTER TABLE "code_change" DROP COLUMN "proposed_patch";