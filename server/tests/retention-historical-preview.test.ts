import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), files: vi.fn(), stat: vi.fn() }));
vi.mock("../db.js", () => ({ pool: { query: mocks.query } }));
vi.mock("node:fs/promises", () => ({ default: { readdir: mocks.files, lstat: mocks.stat } }));
import { historicalRetentionPreview } from "../privacy/historicalPreview.js";

it("protects saved-report references in old URL formats without reading or deleting file contents", async () => {
  mocks.query.mockImplementation(async (sql: string) => ({
    rows: sql.includes("SELECT filename") ? [
      { reference: "new-registered.pdf" },
      { reference: "/api/files/saved-current.pdf" },
      { reference: "https://old.example.invalid/uploads/saved%20legacy.pdf?download=1" },
    ] : [{ total: 2, older_than_24h: 2, oldest: "2026-08-01", newest: "2026-09-01" }],
  }));
  mocks.files.mockResolvedValue(["new-registered.pdf", "saved-current.pdf", "saved legacy.pdf", "untracked-private-name.pdf"]);
  mocks.stat.mockResolvedValue({ isFile: () => true, size: 100, mtime: new Date("2026-08-01") });
  const result = await historicalRetentionPreview();
  expect(result.legacyUploads.untrackedFiles).toBe(1);
  expect(result.legacyUploads.ownershipConfirmed).toBe(false);
  expect(result.historicalDeletionEnabled).toBe(false);
  expect(mocks.stat).toHaveBeenCalledOnce();
  expect(mocks.query.mock.calls.some(([sql]) => /\b(DELETE|UPDATE|INSERT)\b/i.test(sql))).toBe(false);
  expect(JSON.stringify(result)).not.toMatch(/saved-current|untracked-private-name|saved legacy|download=1/);
});
