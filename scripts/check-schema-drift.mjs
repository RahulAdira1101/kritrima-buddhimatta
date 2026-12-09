#!/usr/bin/env node
/**
 * Standalone CI / pre-deploy schema drift check.
 *
 * Runs two checks against shared/schema.ts and the live database, and exits
 * non-zero if either finds drift:
 *
 *  1. Missing columns — the code declares a column the database does not
 *     have. Causes a live `column "..." does not exist` 500 the moment a
 *     query touches it.
 *  2. Push-diff drift — the same read-only diff `drizzle-kit push` computes,
 *     without applying it. Catches constraint-name mismatches and undeclared
 *     tables Drizzle would otherwise offer to DROP, which forces a data-loss
 *     confirmation prompt the next time someone runs `drizzle-kit push`
 *     interactively (see server/schemaDrift.ts for the incident this
 *     replays).
 *
 * Run this against a target environment's DATABASE_URL before deploying to
 * that environment, so drift is caught here instead of blocking a real
 * `drizzle-kit push` or surfacing as a live error. See server/schemaDrift.ts
 * for the comparison logic and replit.md's "Database schema changes" section
 * for how to apply a fix once drift is reported.
 *
 * Run: `npm run check-schema-drift` (uses this shell's DATABASE_URL).
 */
import { Pool } from "pg";
import { findSchemaDrift, formatDrift, findPushDrift, formatPushDrift } from "../server/schemaDrift.js";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL not set — cannot check for schema drift.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost") || process.env.DATABASE_URL.includes("127.0.0.1")
    ? false
    : { rejectUnauthorized: false },
});

let failed = false;

try {
  const drift = await findSchemaDrift(pool);
  if (drift.length === 0) {
    console.log("✅ No missing-column drift: every column in shared/schema.ts exists in the database.");
  } else {
    console.error(`❌ Missing-column drift detected:\n${formatDrift(drift)}`);
    failed = true;
  }

  const pushDrift = await findPushDrift(pool);
  if (!pushDrift.hasDataLoss && pushDrift.statementsToExecute.length === 0) {
    console.log("✅ No push-diff drift: `drizzle-kit push` would have nothing to do.");
  } else {
    console.error(`❌ Push-diff drift detected — \`drizzle-kit push\` is not a no-op:\n${formatPushDrift(pushDrift)}`);
    if (pushDrift.hasDataLoss) {
      console.error(
        "\nThis would require an interactive data-loss confirmation (truncate/drop) the next time someone runs `drizzle-kit push` against this database — fix the mismatch (e.g. rename a constraint, or add the table/column to shared/schema.ts or drizzle.config.ts's tablesFilter) before deploying.",
      );
    }
    failed = true;
  }
} finally {
  await pool.end();
}

if (failed) {
  process.exit(1);
}
