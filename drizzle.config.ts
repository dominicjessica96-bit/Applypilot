import os from "node:os";
import path from "node:path";

import { config } from "dotenv";
import type { Config } from "drizzle-kit";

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

const databaseUrl = process.env.DATABASE_URL;

const drizzleConfig: Config = databaseUrl
  ? {
      dialect: "postgresql",
      schema: "./src/lib/db/schema/index.ts",
      out: "./drizzle",
      dbCredentials: { url: databaseUrl },
      strict: true,
      verbose: true,
    }
  : {
      dialect: "postgresql",
      driver: "pglite",
      schema: "./src/lib/db/schema/index.ts",
      out: "./drizzle",
      dbCredentials: { url: localPglitePath() },
      strict: true,
      verbose: true,
    };

export default drizzleConfig;
