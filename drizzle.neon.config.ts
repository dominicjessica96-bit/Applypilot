import { config } from "dotenv";
import type { Config } from "drizzle-kit";

// Hosted database only (Neon). Kept separate from drizzle.config.ts so local
// development stays on the embedded PGlite database and a stale DATABASE_URL in
// the shell can never point a local migration at production.
config({ path: [".env.neon"], override: true });

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is missing. Create .env.neon with a Neon pooled connection string (see .env.example).",
  );
}

const drizzleConfig: Config = {
  dialect: "postgresql",
  schema: "./src/lib/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: databaseUrl },
  strict: true,
  verbose: true,
};

export default drizzleConfig;
