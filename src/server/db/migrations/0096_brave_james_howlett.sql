CREATE TYPE "public"."capture_file_content_kind" AS ENUM('text', 'binary');--> statement-breakpoint
ALTER TYPE "public"."code_change_attribution_basis" ADD VALUE 'idle_window';--> statement-breakpoint
ALTER TYPE "public"."code_change_origin" ADD VALUE 'untracked';--> statement-breakpoint
CREATE TABLE "capture_file_version" (
	"scope_id" text NOT NULL,
	"git_sha" text NOT NULL,
	"content_kind" "capture_file_content_kind" NOT NULL,
	"byte_size" integer NOT NULL,
	"body_sha256" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "capture_file_version_scope_id_git_sha_pk" PRIMARY KEY("scope_id","git_sha"),
	CONSTRAINT "capture_file_version_body_check" CHECK (("capture_file_version"."content_kind" = 'text') = ("capture_file_version"."body_sha256" is not null))
);
--> statement-breakpoint
ALTER TABLE "capture_event" ADD COLUMN "ingest_ordinal" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "code_change" ADD COLUMN "before_sha256" text;--> statement-breakpoint
ALTER TABLE "code_change" ADD COLUMN "after_sha256" text;--> statement-breakpoint
ALTER TABLE "capture_file_version" ADD CONSTRAINT "capture_file_version_scope_id_capture_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."capture_scope"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_file_version" ADD CONSTRAINT "capture_file_version_body_fk" FOREIGN KEY ("scope_id","body_sha256") REFERENCES "public"."capture_body"("scope_id","sha256") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_change" ADD CONSTRAINT "code_change_before_body_fk" FOREIGN KEY ("scope_id","before_sha256") REFERENCES "public"."capture_body"("scope_id","sha256") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_change" ADD CONSTRAINT "code_change_after_body_fk" FOREIGN KEY ("scope_id","after_sha256") REFERENCES "public"."capture_body"("scope_id","sha256") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_worktree" DROP COLUMN "last_snapshot_at";--> statement-breakpoint
ALTER TABLE "capture_event" ADD CONSTRAINT "capture_event_stream_ordinal_unique" UNIQUE("stream_id","ingest_ordinal");