CREATE TABLE "match_analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"job_id" uuid NOT NULL,
	"profile_revision" integer NOT NULL,
	"job_content_hash" text NOT NULL,
	"analyzer_version" text NOT NULL,
	"input_hash" text NOT NULL,
	"criteria" jsonb NOT NULL,
	"summary" jsonb NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "match_analyses" ADD CONSTRAINT "match_analyses_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_analyses" ADD CONSTRAINT "match_analyses_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "match_analyses_cache_key_idx" ON "match_analyses" USING btree ("user_id","job_id","profile_revision","job_content_hash","analyzer_version");--> statement-breakpoint
CREATE INDEX "match_analyses_user_id_idx" ON "match_analyses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "match_analyses_job_id_idx" ON "match_analyses" USING btree ("job_id");