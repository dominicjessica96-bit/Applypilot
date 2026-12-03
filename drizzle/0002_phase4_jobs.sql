ALTER TABLE "jobs" ADD COLUMN "created_by_user_id" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_sources_name_idx" ON "job_sources" USING btree ("name");--> statement-breakpoint
CREATE INDEX "jobs_created_by_user_id_idx" ON "jobs" USING btree ("created_by_user_id");