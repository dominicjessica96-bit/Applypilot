import { config } from "dotenv";

/**
 * Purges against the embedded database by default. Pass `--hosted` to use the
 * Neon connection in `.env.neon` instead.
 */
const hosted = process.argv.includes("--hosted");

config({ path: hosted ? [".env.neon"] : [".env.local", ".env"] });

/**
 * Deletes accounts whose deletion was requested more than 24 hours ago.
 * Usage: npm run db:purge [-- --hosted] [-- --hours 0]
 * `--hours` exists for testing; the production schedule should use the default.
 */
const DEFAULT_RETENTION_HOURS = 24;

function retentionHours(): number {
  const index = process.argv.indexOf("--hours");
  if (index === -1) return DEFAULT_RETENTION_HOURS;

  const value = Number(process.argv[index + 1]);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error("--hours must be a non-negative number");
  }

  return value;
}

async function main() {
  const { purgeDeletedAccounts } =
    await import("../src/lib/repositories/accounts");

  const hours = retentionHours();
  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
  const result = await purgeDeletedAccounts(cutoff);

  console.log(
    `[purge] ${result.purged.length} account(s) removed, ${result.failed.length} failed (retention ${hours}h).`,
  );

  if (result.purged.length > 0) {
    console.log(`[purge] ids: ${result.purged.join(", ")}`);
  }

  if (result.failed.length > 0) {
    console.error(`[purge] retry ids: ${result.failed.join(", ")}`);
    process.exit(1);
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error("[purge] Failed:", error);
    process.exit(1);
  },
);
