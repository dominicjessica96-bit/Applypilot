import { mkdirSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import {
  drizzle as drizzleNode,
  type NodePgDatabase,
} from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { Pool } from "pg";

import { defaultPglitePath, env } from "@/lib/env";

import * as schema from "./schema";

/**
 * Both drivers expose the same Drizzle PostgreSQL query builder. We type the
 * instance as the node-postgres variant so product code has one clean type;
 * PGlite is API-compatible at runtime and is only used outside production.
 */
export type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __applypilotDb?: Database;
};

function createDatabase(): Database {
  if (env.DATABASE_URL) {
    const pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
    });

    return drizzleNode(pool, { schema });
  }

  const dataDir = defaultPglitePath();

  if (!dataDir.startsWith("memory://")) {
    mkdirSync(dataDir, { recursive: true });
  }

  const client = new PGlite(dataDir);

  return drizzlePglite(client, { schema }) as unknown as Database;
}

/**
 * The client is created on first use, not at import time. `next build` imports
 * route modules in several workers; eagerly opening the same embedded database
 * from each worker would corrupt or lock it.
 */
function getDatabase(): Database {
  if (globalForDb.__applypilotDb) {
    return globalForDb.__applypilotDb;
  }

  const instance = createDatabase();

  if (!env.isProduction) {
    globalForDb.__applypilotDb = instance;
  }

  return instance;
}

export const db: Database = new Proxy({} as Database, {
  get(_target, property) {
    const instance = getDatabase();
    const value = Reflect.get(instance, property, instance);

    return typeof value === "function" ? value.bind(instance) : value;
  },
  has(_target, property) {
    return property in getDatabase();
  },
  ownKeys() {
    return Reflect.ownKeys(getDatabase());
  },
  getOwnPropertyDescriptor(_target, property) {
    return Reflect.getOwnPropertyDescriptor(getDatabase(), property);
  },
});

export { schema };
