import os from "node:os";
import path from "node:path";

import { config } from "dotenv";
import type { Config } from "drizzle-kit";

// Local development config. Deliberately ignores DATABASE_URL so a hosted
// database can never be migrated by accident from a laptop. Hosted migrations
// live in drizzle.neon.config.ts (`npm run db:migrate:neon`).
config({ path: [".env.local", ".env"] });

function localPglitePath(): string {
  if (process.env.PGLITE_PATH) return process.env.PGLITE_PATH;

  if (process.platform === "win32") {
    return path.join(
      process.env.LOCALAPPDATA ?? os.homedir(),
      "ApplyPilot",
      "pglite",
    );
  }

  return path.join(process.cwd(), ".data", "pglite");
}

const drizzleConfig: Config = {
  dialect: "postgresql",
  driver: "pglite",
  schema: "./src/lib/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: localPglitePath() },
  strict: true,
  verbose: true,
};

export default drizzleConfig;
