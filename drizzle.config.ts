import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./shared/schema.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
  // "session" is owned and managed by connect-pg-simple (see server/index.ts),
  // not by shared/schema.ts. Without this filter, `drizzle-kit push` treats it
  // as an undeclared table and offers to DROP it — a data-destroying prompt on
  // every sync since it will never appear in the Drizzle schema.
  tablesFilter: ["!session"],
});
