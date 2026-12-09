import express from "express";
import { securityHeaders, protectApi } from "./privacy/security.js";
import { privacyRouter } from "./privacy/router.js";
import { retentionActivity } from "./privacy/retentionActivity.js";
import { processingGate } from "./privacy/consent.js";
import path from "path";
import { configureClientPages } from "./clientPages.js";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import router, { migrateLegacyUploadedReports } from "./routes.js";
import { startWeeklyCheckinCron, startAnalysisQueueSweepCron, startModelHealthCron, startTranslationTaskSweepCron } from "./cron.js";
import { pool } from "./db.js";
import { findSchemaDrift, formatDrift } from "./schemaDrift.js";
import { checkModelHealth } from "./ai/checkModelHealth.js";
import { loadPersistedJargonGaps, flushPendingJargonGaps } from "./findings/jargonGaps.js";
import { loadGlossaryOverrides } from "./findings/glossaryAdmin.js";

// Deliberately not derived from import.meta.url: the production build bundles
// this file to CommonJS (dist/index.cjs, see package.json's build:server
// script) where import.meta.url is unavailable and would silently resolve to
// an empty path, breaking static file serving. Both the dev entry point
// (server/index.ts run from the project root via start.sh) and the bundled
// production entry (dist/index.cjs run from the project root) execute with
// the project root as cwd, so resolving relative to it works in both.
const projectRoot = process.cwd();

const app = express();
const isDev = process.env.NODE_ENV !== "production";
// In dev, Vite owns the externally-mapped port 5000 and proxies /api to this
// server on 3001 (see start.sh + vite.config.ts). In production there is no
// Vite process — this same server serves the built frontend AND the API as
// a single process, so it must bind to the one port Replit's deployment
// health check actually probes: 5000 (see .replit's port mapping, localPort
// 5000 -> externalPort 80). Binding to 3001 in production leaves 5000
// unanswered and the deploy's startup probe fails forever.
const PORT = Number(process.env.PORT) || (isDev ? 3001 : 5000);

app.use(securityHeaders);
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Trust the first proxy hop so secure session cookies work behind TLS-terminating
// reverse proxies (e.g. Replit's deployment edge, nginx, etc.)
app.set("trust proxy", 1);

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) throw new Error("SESSION_SECRET environment variable is required");

// Persist sessions in Postgres (reusing the app's existing pool) instead of
// the express-session default in-memory store. The in-memory store loses
// every logged-in user whenever the process restarts/redeploys/autoscales,
// which was silently resetting in-progress work (e.g. the Disease Simulation
// Framework) back to its initial state on the next page load.
const PgSessionStore = connectPgSimple(session);

app.use(
  session({
    store: new PgSessionStore({
      pool,
      tableName: "session",
      createTableIfMissing: true,
    }),
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: !isDev,
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    },
  })
);

app.use("/api", protectApi);
app.use("/api", retentionActivity);
app.use("/api/privacy", privacyRouter);
app.use("/api", processingGate, router);

if (!isDev) {
  configureClientPages(app, path.join(projectRoot, "dist"));
}

async function startServer() {
  // Fail loudly at startup instead of letting a missing column surface as a
  // live 500 the first time a real request touches it. See server/schemaDrift.ts
  // and replit.md's "Database schema changes" section for why this exists and
  // how to fix a reported drift.
  try {
    const drift = await findSchemaDrift(pool);
    if (drift.length > 0) {
      console.error(
        `[schema-drift] shared/schema.ts declares columns the database does not have:\n${formatDrift(drift)}\n` +
          `[schema-drift] Fix with a targeted ALTER TABLE (see replit.md) before this environment can serve correct data.`,
      );
      if (!isDev) {
        throw new Error("Refusing to start in production with database schema drift (see [schema-drift] log above).");
      }
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Refusing to start")) throw error;
    // A drift-check failure itself (e.g. transient DB connectivity) should
    // not block startup — only a confirmed drift result should.
    console.error("[schema-drift] Could not check for schema drift (continuing startup):", error);
  }

  const migratedUploads = await migrateLegacyUploadedReports();
  if (migratedUploads > 0) {
    console.info(`[security] Encrypted ${migratedUploads} legacy uploaded report(s) at startup.`);
  }

  // Seed the jargon-gap accumulator from its persisted store so counts
  // carried over from before this restart aren't lost. See
  // server/findings/jargonGaps.ts.
  await loadPersistedJargonGaps();

  // Replay any glossary entries a reviewer promoted from the admin page
  // before this restart. Must run before requests are accepted so the
  // jargon-gap tracker and glossary lookups see them from the first request.
  await loadGlossaryOverrides();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`API server running on http://0.0.0.0:${PORT}`);
    startWeeklyCheckinCron();
    startAnalysisQueueSweepCron();
    startModelHealthCron();
    startTranslationTaskSweepCron();
    checkModelHealth().catch((err) => console.error("[model-health] boot check failed:", err));
  });
}

// Jargon-gap counts are now batched in memory and flushed on an interval
// (see server/findings/jargonGaps.ts) rather than written on every finding,
// so a clean shutdown must flush whatever is still pending or those hits
// would otherwise be lost instead of just delayed.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    flushPendingJargonGaps()
      .catch((err) => console.warn(`[jargon-gaps] shutdown flush failed (suppressed):`, err))
      .finally(() => process.exit(0));
  });
}

void startServer().catch((error) => {
  console.error("API startup failed while securing uploaded reports:", error);
  process.exit(1);
});

export default app;
