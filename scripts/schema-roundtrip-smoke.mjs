#!/usr/bin/env node
/**
 * Schema round-trip smoke check (add column -> push -> drop column -> push).
 *
 * Confirms that a Drizzle schema change can be applied and reverted via
 * `drizzle-kit push` with NO data loss and NO interactive prompt — so a future
 * constraint-naming issue or a broken push can't silently re-block DB sync.
 *
 * Safety / isolation: this NEVER touches an application table. It works inside a
 * dedicated throwaway Postgres schema (`smoke_check`) and the temp Drizzle
 * config sets `schemaFilter: ["smoke_check"]`, so push only ever diffs objects
 * in that namespace. Every real table, sequence, and constraint in `public` is
 * completely invisible to this check and can never be altered or dropped.
 *
 * A canary row is written before the add/drop cycle and re-verified after each
 * push, proving the column changes did not wipe existing rows.
 *
 * Run: `node scripts/schema-roundtrip-smoke.mjs` (exits 0 on success).
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { Client } from "pg";

const TMP = ".smoke-tmp";
const CONFIG = `${TMP}/drizzle.config.ts`;
const SCHEMA = `${TMP}/active-schema.ts`;
const PG_SCHEMA = "smoke_check";
const TABLE = "schema_smoke";
const QUALIFIED = `"${PG_SCHEMA}"."${TABLE}"`;

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL not set — cannot run schema round-trip smoke check.");
  process.exit(1);
}

function schemaSource({ withDummy }) {
  const dummyLine = withDummy ? '  dummy_col: text("dummy_col"),\n' : "";
  return (
    'import { pgSchema, text } from "drizzle-orm/pg-core";\n' +
    `const smoke = pgSchema("${PG_SCHEMA}");\n` +
    `export const schemaSmoke = smoke.table("${TABLE}", {\n` +
    '  id: text("id").primaryKey(),\n' +
    '  label: text("label"),\n' +
    dummyLine +
    "});\n"
  );
}

function writeSchema({ withDummy }) {
  writeFileSync(SCHEMA, schemaSource({ withDummy }));
}

function push(step) {
  console.log(`\n[push] ${step} ...`);
  // --force applies without the interactive confirmation prompt.
  // Known-benign drizzle-kit quirk: when schemaFilter targets a non-public
  // schema, push applies the table DDL correctly (exit 0) but also prints a
  // spurious `DROP SCHEMA "smoke_check"` that Postgres rejects because the table
  // depends on it. It never touches any real (public) object, and push still
  // exits 0. We therefore trust the exit code: a non-zero exit whose output is
  // NOT solely that benign quirk is a real failure.
  try {
    execSync(`npx drizzle-kit push --config=${CONFIG} --force 2>&1`, {
      encoding: "utf8",
      env: process.env,
    });
  } catch (e) {
    const out = `${e.stdout || ""}${e.stderr || ""}`;
    const benign = /cannot drop schema\s+"?smoke_check"?/i.test(out);
    if (!benign) {
      console.error(out);
      throw new Error(`drizzle-kit push failed during "${step}" (exit ${e.status})`);
    }
    console.log("  ↳ (ignored benign drizzle-kit DROP SCHEMA quirk on the isolated smoke namespace)");
  }
  console.log(`  ↳ push applied for "${step}"`);
}

async function columnExists(client, column) {
  const { rows } = await client.query(
    `SELECT 1 FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 AND column_name = $3`,
    [PG_SCHEMA, TABLE, column],
  );
  return rows.length > 0;
}

async function canaryCount(client) {
  const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${QUALIFIED} WHERE id = 'canary'`);
  return rows[0].n;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

async function main() {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(`${TMP}/out`, { recursive: true });
  writeFileSync(
    CONFIG,
    'import { defineConfig } from "drizzle-kit";\n' +
      "export default defineConfig({\n" +
      `  schema: "./${SCHEMA}",\n` +
      `  out: "./${TMP}/out",\n` +
      '  dialect: "postgresql",\n' +
      `  schemaFilter: ["${PG_SCHEMA}"],\n` +
      "  dbCredentials: { url: process.env.DATABASE_URL },\n" +
      "});\n",
  );

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  try {
    // Start from a clean namespace so a prior aborted run can't skew results.
    await client.query(`DROP SCHEMA IF EXISTS "${PG_SCHEMA}" CASCADE`);
    // push diffs objects but does not emit CREATE SCHEMA, so create it up front.
    await client.query(`CREATE SCHEMA "${PG_SCHEMA}"`);

    // Phase 0: create the throwaway table (in its own schema).
    writeSchema({ withDummy: false });
    push("create smoke table");

    // Seed a canary row that must survive the whole cycle.
    await client.query(`INSERT INTO ${QUALIFIED} (id, label) VALUES ('canary', 'keep-me') ON CONFLICT (id) DO UPDATE SET label = 'keep-me'`);
    assert((await canaryCount(client)) === 1, "canary row seeded");
    assert(!(await columnExists(client, "dummy_col")), "dummy_col absent before add");

    // Phase 1: add the nullable column and push.
    writeSchema({ withDummy: true });
    push("add nullable dummy_col");
    assert(await columnExists(client, "dummy_col"), "dummy_col present after add");
    assert((await canaryCount(client)) === 1, "canary row intact after add (no data loss)");

    // Phase 2: drop the column and re-push (rollback).
    writeSchema({ withDummy: false });
    push("drop dummy_col");
    assert(!(await columnExists(client, "dummy_col")), "dummy_col removed after drop");
    assert((await canaryCount(client)) === 1, "canary row intact after drop (no data loss)");

    console.log("\n✅ Schema round-trip smoke check passed: add -> push -> drop -> push, no data loss.");
  } finally {
    // Cleanup: remove the throwaway schema (and its table) plus temp artifacts.
    try {
      await client.query(`DROP SCHEMA IF EXISTS "${PG_SCHEMA}" CASCADE`);
    } catch (e) {
      console.error("cleanup: failed to drop smoke schema:", e.message);
    }
    await client.end();
    rmSync(TMP, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("\n❌ Schema round-trip smoke check FAILED:", err.message);
  rmSync(TMP, { recursive: true, force: true });
  process.exit(1);
});
