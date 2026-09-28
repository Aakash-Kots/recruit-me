CREATE TYPE "public"."assessment_recording_end_reason" AS ENUM('completed', 'share_stopped', 'device_lost', 'page_closed');--> statement-breakpoint
CREATE TYPE "public"."assessment_recording_kind" AS ENUM('work_session', 'follow_up');--> statement-breakpoint
CREATE TYPE "public"."assessment_recording_segment_status" AS ENUM('pending', 'uploaded');--> statement-breakpoint
CREATE TYPE "public"."assessment_recording_status" AS ENUM('recording', 'ended');--> statement-breakpoint
CREATE TYPE "public"."assessment_recording_stream" AS ENUM('screen', 'camera');--> statement-breakpoint
CREATE TABLE "assessment_recording" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"kind" "assessment_recording_kind" NOT NULL,
	"status" "assessment_recording_status" DEFAULT 'recording' NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp,
	"end_reason" "assessment_recording_end_reason",
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_recording_ended_check" CHECK (("assessment_recording"."status" = 'ended') = ("assessment_recording"."ended_at" is not null and "assessment_recording"."end_reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "assessment_recording_segment" (
	"id" text PRIMARY KEY NOT NULL,
	"recording_id" text NOT NULL,
	"stream" "assessment_recording_stream" NOT NULL,
	"ordinal" integer NOT NULL,
	"storage_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp NOT NULL,
	"byte_size" integer NOT NULL,
	"status" "assessment_recording_segment_status" DEFAULT 'pending' NOT NULL,
	"uploaded_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_recording" ADD CONSTRAINT "assessment_recording_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_recording_segment" ADD CONSTRAINT "assessment_recording_segment_recording_id_assessment_recording_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."assessment_recording"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_recording_live_idx" ON "assessment_recording" USING btree ("assessment_id","kind") WHERE status = 'recording';--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_recording_segment_ordinal_idx" ON "assessment_recording_segment" USING btree ("recording_id","stream","ordinal");