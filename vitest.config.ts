import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    globals: true,
    // Server-side tests run in Node; frontend component tests use jsdom
    include: [
      "server/**/*.test.ts",
      "shared/**/*.test.ts",
      "tests/**/*.test.ts",
      "src/**/*.test.tsx",
      "src/**/*.test.ts",
    ],
    environmentMatchGlobs: [
      ["src/**/*.test.tsx", "jsdom"],
      ["src/**/*.test.ts", "jsdom"],
    ],
    setupFiles: ["src/test-setup.ts"],
  },
});
