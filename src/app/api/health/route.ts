import { sql } from "drizzle-orm";
import { connection } from "next/server";

import { db } from "@/lib/db";
import { checkStorageHealth } from "@/lib/storage/blob";

const NO_STORE = { "Cache-Control": "no-store" };

async function databaseReachable(): Promise<boolean> {
  try {
    await db.execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}

async function storageReachable(): Promise<boolean> {
  try {
    await checkStorageHealth();
    return true;
  } catch {
    return false;
  }
}

/**
 * GET /api/health
 *
 * Public liveness/readiness probe: checks database and storage reachability
 * without returning provider details, error messages, or secrets.
 */
export async function GET() {
  await connection();

  const [database, storage] = await Promise.all([
    databaseReachable(),
    storageReachable(),
  ]);
  const ok = database && storage;

  return Response.json(
    {
      ok,
      service: "applypilot",
      checks: {
        database: database ? "ok" : "error",
        storage: storage ? "ok" : "error",
      },
    },
    { status: ok ? 200 : 503, headers: NO_STORE },
  );
}
