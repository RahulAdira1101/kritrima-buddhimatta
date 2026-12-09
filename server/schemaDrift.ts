import { getTableColumns, getTableName, is, Table } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import * as schema from "../shared/schema.js";

// "session" is owned and managed by connect-pg-simple (see server/index.ts),
// not by shared/schema.ts — keep this in sync with drizzle.config.ts's
// tablesFilter so the push-diff check ignores the same table Drizzle CLI does.
const TABLES_FILTER = ["!session"];

interface TableDrift {
  table: string;
  missingColumns: string[];
}

/**
 * Compares every pgTable exported from shared/schema.ts against the live
 * database's actual columns and returns any column the code expects that the
 * database does not have.
 *
 * This exists because Drizzle schema changes in this project are not applied
 * automatically on deploy (see replit.md's "Database schema changes" section
 * for why `drizzle-kit push` can't run unattended here) — a column can be
 * added to shared/schema.ts, merged, and shipped while the actual database
 * still lacks it. Every query that touches that column then throws
 * `column "..." does not exist` at request time, surfacing as a 500 to a real
 * user instead of failing at deploy/startup where it's cheap to catch.
 *
 * Deliberately only reports MISSING columns (schema has it, DB doesn't) —
 * that is the exact failure mode that causes a live 500. An extra column the
 * DB has but the schema doesn't is not dangerous (nothing queries it) and is
 * often an intentional legacy/manual column, so it is not treated as drift.
 */
export async function findSchemaDrift(pool: Pool): Promise<TableDrift[]> {
  const tables = Object.values(schema).filter((value): value is Table => is(value, Table));

  const { rows } = await pool.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
  );
  const dbColumnsByTable = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!dbColumnsByTable.has(row.table_name)) dbColumnsByTable.set(row.table_name, new Set());
    dbColumnsByTable.get(row.table_name)!.add(row.column_name);
  }

  const drift: TableDrift[] = [];
  for (const table of tables) {
    const tableName = getTableName(table);
    const dbColumns = dbColumnsByTable.get(tableName);
    if (!dbColumns) {
      // Whole table missing is its own, louder failure (every query against
      // it throws immediately) — still worth reporting the same way.
      drift.push({ table: tableName, missingColumns: ["<entire table>"] });
      continue;
    }
    const expectedColumns = Object.values(getTableColumns(table)).map((column) => column.name);
    const missingColumns = expectedColumns.filter((name) => !dbColumns.has(name));
    if (missingColumns.length > 0) {
      drift.push({ table: tableName, missingColumns });
    }
  }
  return drift;
}

export function formatDrift(drift: TableDrift[]): string {
  return drift
    .map((d) => `  - ${d.table}: missing column(s) ${d.missingColumns.join(", ")}`)
    .join("\n");
}

export interface PushDrift {
  /** True if applying the pending statements would truncate/drop data. */
  hasDataLoss: boolean;
  warnings: string[];
  /** SQL statements `drizzle-kit push` would run to reconcile the DB with shared/schema.ts. */
  statementsToExecute: string[];
}

/**
 * Runs the same schema diff that `drizzle-kit push` runs, without applying
 * it or prompting, and returns whether it would need a data-destroying
 * confirmation.
 *
 * findSchemaDrift() above only catches columns the code expects that the DB
 * lacks. It cannot see constraint-name mismatches (e.g. a unique constraint
 * named `users_email_key` in the DB vs. `users_email_unique` in the Drizzle
 * snapshot) or undeclared tables Drizzle would offer to DROP — both of which
 * previously slipped through unnoticed until someone ran `drizzle-kit push`
 * interactively and hit a data-loss prompt. This function surfaces that same
 * class of drift programmatically so it can be checked in CI/pre-deploy
 * instead of discovered at push time.
 *
 * Never call `.apply()` on the result here — this function is read-only by
 * design; only the interactive `npm run db:push` should ever write schema
 * changes.
 */
export async function findPushDrift(pool: Pool): Promise<PushDrift> {
  const { pushSchema } = await import("drizzle-kit/api");
  const db = drizzle(pool, { schema });
  try {
    const { hasDataLoss, warnings, statementsToExecute } = await pushSchema(
      schema,
      db,
      undefined,
      TABLES_FILTER,
    );
    return { hasDataLoss, warnings, statementsToExecute };
  } catch (error) {
    // drizzle-kit's push diff itself needs an interactive yes/no for certain
    // ambiguous statements (e.g. "add a UNIQUE constraint to a column that
    // already has data — truncate the table if it fails?"), and throws
    // instead of returning a result when it can't get one (no TTY, exactly
    // the environment this check runs in). That is itself the exact class of
    // drift this check exists to catch, so treat it as data loss rather than
    // letting it crash the process with a raw stack trace.
    if (error instanceof Error && /interactive prompts require a tty/i.test(error.message)) {
      return {
        hasDataLoss: true,
        warnings: [
          `drizzle-kit push needs an interactive confirmation it can't get here: ${error.message}`,
        ],
        statementsToExecute: [],
      };
    }
    throw error;
  }
}

export function formatPushDrift(drift: PushDrift): string {
  const lines: string[] = [];
  if (drift.warnings.length > 0) {
    lines.push("  Warnings:");
    for (const warning of drift.warnings) lines.push(`    - ${warning}`);
  }
  if (drift.statementsToExecute.length > 0) {
    lines.push("  Pending statement(s) drizzle-kit push would run:");
    for (const statement of drift.statementsToExecute) lines.push(`    - ${statement}`);
  }
  if (drift.hasDataLoss) {
    lines.push("  ⚠ At least one statement above is DATA-DESTRUCTIVE (would prompt for confirmation in `drizzle-kit push`).");
  }
  return lines.join("\n");
}
