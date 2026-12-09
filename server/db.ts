import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "../shared/schema.js";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set.");
}

function sslModeOf(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).searchParams.get("sslmode");
  } catch {
    return null;
  }
}

// Managed providers (Neon, Supabase, Railway …) require TLS; an in-container
// Postgres — a local one, or Replit's built-in database, which says so with
// `sslmode=disable` — refuses the handshake outright, so asking for TLS there
// fails every query with "the server does not support SSL connections".
const isLocalDb =
  process.env.DATABASE_URL.includes("localhost") ||
  process.env.DATABASE_URL.includes("127.0.0.1") ||
  sslModeOf(process.env.DATABASE_URL) === "disable";

/**
 * SSL is configured explicitly on the Pool below, so an `sslmode` query param
 * in DATABASE_URL is redundant — and pg-connection-string prints a noisy
 * deprecation warning on every boot for 'prefer' | 'require' | 'verify-ca'
 * (they're currently treated as 'verify-full', which will change in pg v9).
 * Dropping the param keeps the connection behaviour identical while removing
 * the warning; it must NOT change whether TLS is used, only who decides it.
 */
function connectionStringWithoutSslMode(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    if (!url.searchParams.has("sslmode")) return rawUrl;
    url.searchParams.delete("sslmode");
    return url.toString();
  } catch {
    // Not a parseable URL (e.g. a libpq key=value DSN) — leave it untouched
    // rather than risk mangling a connection string that already works.
    return rawUrl;
  }
}

// Enable SSL for the database connection so traffic between the application
// and PostgreSQL is encrypted in transit.  rejectUnauthorized is false to
// accommodate managed-database certificates (Neon, Supabase, Railway, etc.)
// without requiring the CA bundle to be bundled in the container.
export const pool = new Pool({
  connectionString: connectionStringWithoutSslMode(process.env.DATABASE_URL),
  ssl: isLocalDb ? false : { rejectUnauthorized: false },
});
export const db = drizzle(pool, { schema });
