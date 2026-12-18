import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { sql } from "drizzle-orm";

import { db } from "@/lib/db";

let migrated = false;

async function migrate(): Promise<void> {
  const directory = path.join(process.cwd(), "drizzle");
  const files = readdirSync(directory)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    throw new Error("No SQL migrations found in ./drizzle");
  }

  for (const file of files) {
    const contents = readFileSync(path.join(directory, file), "utf8");

    for (const statement of contents.split("--> statement-breakpoint")) {
      const trimmed = statement.trim();

      if (trimmed) {
        await db.execute(sql.raw(trimmed));
      }
    }
  }

  migrated = true;
}

/**
 * Applies migrations once per worker, then truncates every table between test
 * files. Tests always start from an empty database.
 */
export async function setupTestDatabase(): Promise<void> {
  if (!migrated) {
    await migrate();
  }

  await db.execute(sql`
    truncate table
      application_artifacts,
      applications,
      audit_events,
      cv_files,
      job_preferences,
      match_analyses,
      profile_facts,
      profile_snapshots,
      career_profiles,
      profiles,
      jobs,
      job_sources,
      verification,
      session,
      account,
      "user"
    restart identity cascade
  `);
}

export async function createUser(
  id: string,
  email = `${id}@example.test`,
): Promise<string> {
  await db.execute(sql`
    insert into "user" (id, name, email, email_verified)
    values (${id}, ${`User ${id}`}, ${email}, true)
  `);

  return id;
}

export { db };
