CREATE TYPE "public"."assessment_follow_up_status" AS ENUM('pending', 'in_progress', 'completed', 'expired');--> statement-breakpoint
CREATE TABLE "assessment_follow_up" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"status" "assessment_follow_up_status" DEFAULT 'pending' NOT NULL,
	"due_at" timestamp NOT NULL,
	"consented_at" timestamp,
	"started_at" timestamp,
	"completed_at" timestamp,
	"recording_id" text,
	"final_diff_storage_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_follow_up_completed_check" CHECK (("assessment_follow_up"."status" = 'completed') = ("assessment_follow_up"."completed_at" is not null)),
	CONSTRAINT "assessment_follow_up_started_check" CHECK ("assessment_follow_up"."status" not in ('in_progress', 'completed') or ("assessment_follow_up"."started_at" is not null and "assessment_follow_up"."consented_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "assessment_follow_up_answer" (
	"id" text PRIMARY KEY NOT NULL,
	"follow_up_id" text NOT NULL,
	"question_id" text NOT NULL,
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "follow_up_disclosure_version" integer;--> statement-breakpoint
ALTER TABLE "assessment_follow_up" ADD CONSTRAINT "assessment_follow_up_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_follow_up" ADD CONSTRAINT "assessment_follow_up_recording_id_assessment_recording_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."assessment_recording"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_follow_up_answer" ADD CONSTRAINT "assessment_follow_up_answer_follow_up_id_assessment_follow_up_id_fk" FOREIGN KEY ("follow_up_id") REFERENCES "public"."assessment_follow_up"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_follow_up_assessment_idx" ON "assessment_follow_up" USING btree ("assessment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_follow_up_answer_question_idx" ON "assessment_follow_up_answer" USING btree ("follow_up_id","question_id");