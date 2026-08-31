import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/server/db/schema";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read an integer env var, falling back to a default when unset/invalid. */
function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// App runtime uses the Supabase transaction pooler (6543) when provided,
// falling back to the direct URL. Migrations use DATABASE_URL directly.
const connectionString =
  process.env.DATABASE_POOL_URL ?? process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_POOL_URL or DATABASE_URL must be set to create the database pool.",
  );
}

const pool = new Pool({
  connectionString,
  max: envInt("DB_POOL_MAX", 10),
  idleTimeoutMillis: envInt("DB_POOL_IDLE_TIMEOUT", 30_000),
  connectionTimeoutMillis: envInt("DB_POOL_CONNECT_TIMEOUT", 10_000),
});

/** The primary Drizzle client used for reads and writes. */
export const db = drizzle(pool, { schema });

/** Read client; a read replica pool can be swapped in here later. */
export const dbRead = db;

/** A Drizzle transaction handle, for services that take one. */
export type DrizzleTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0];

/** Either the base client or an open transaction — every service accepts this. */
export type DbOrTransaction = typeof db | DrizzleTransaction;
