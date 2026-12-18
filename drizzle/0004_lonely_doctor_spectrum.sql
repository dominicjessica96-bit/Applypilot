CREATE TABLE "application_artifacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"format" text NOT NULL,
	"content" jsonb NOT NULL,
	"grounding_report" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "application_artifacts" ADD CONSTRAINT "application_artifacts_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_artifacts_application_id_idx" ON "application_artifacts" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "application_artifacts_app_kind_idx" ON "application_artifacts" USING btree ("application_id","kind");