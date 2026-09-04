CREATE TABLE "resume_certification" (
	"id" text PRIMARY KEY NOT NULL,
	"resume_id" text NOT NULL,
	"name" text NOT NULL,
	"issuer" text,
	"issued_on" timestamp,
	"credential_url" text,
	"display_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resume_link" (
	"id" text PRIMARY KEY NOT NULL,
	"resume_id" text NOT NULL,
	"label" text NOT NULL,
	"url" text NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resume_project" (
	"id" text PRIMARY KEY NOT NULL,
	"resume_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"url" text,
	"started_on" timestamp,
	"ended_on" timestamp,
	"display_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "resume" ADD COLUMN "summary_text" text;--> statement-breakpoint
ALTER TABLE "resume_certification" ADD CONSTRAINT "resume_certification_resume_id_resume_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resume"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_link" ADD CONSTRAINT "resume_link_resume_id_resume_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resume"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_project" ADD CONSTRAINT "resume_project_resume_id_resume_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resume"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resume_certification_resume_idx" ON "resume_certification" USING btree ("resume_id");--> statement-breakpoint
CREATE INDEX "resume_link_resume_idx" ON "resume_link" USING btree ("resume_id");--> statement-breakpoint
CREATE INDEX "resume_project_resume_idx" ON "resume_project" USING btree ("resume_id");