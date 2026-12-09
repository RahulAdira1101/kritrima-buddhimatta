import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encryptFileWithHeader, isEncryptedUpload, migrateLegacyUploads, readLegacyUpload, sendDecryptedFile } from "../fileCrypto.js";

const temporaryPaths: string[] = [];

function makeTempFile(contents: Buffer): string {
  const filePath = path.join(os.tmpdir(), `kt-health-crypto-${crypto.randomUUID()}`);
  fs.writeFileSync(filePath, contents);
  temporaryPaths.push(filePath);
  return filePath;
}

afterEach(() => {
  for (const filePath of temporaryPaths.splice(0)) fs.rmSync(filePath, { force: true, recursive: true });
});

describe("encrypted report-file storage", () => {
  it("replaces the on-disk file with a ciphertext envelope and returns the original bytes", async () => {
    const original = Buffer.from("confidential report: Asha Patel, Hb 8.2", "utf8");
    const filePath = makeTempFile(original);
    const response = createResponse();

    await encryptFileWithHeader(filePath);
    const stored = fs.readFileSync(filePath);
    expect(await isEncryptedUpload(filePath)).toBe(true);
    expect(stored.subarray(0, 4).toString()).toBe("KTH1");
    expect(stored.includes(original)).toBe(false);

    await sendDecryptedFile(filePath, response);
    expect(Buffer.concat(response.written)).toEqual(original);
    expect(response.headers["Content-Length"]).toBe(original.length);
  });

  it("identifies and reads a legacy plaintext file for one-time migration", async () => {
    const original = Buffer.from("legacy confidential report", "utf8");
    const filePath = makeTempFile(original);

    expect(await isEncryptedUpload(filePath)).toBe(false);
    expect(await readLegacyUpload(filePath)).toEqual(original);
    await encryptFileWithHeader(filePath);
    expect(await isEncryptedUpload(filePath)).toBe(true);
  });

  it("migrates every legacy upload before the server begins serving requests", async () => {
    const uploadDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "kt-health-uploads-"));
    temporaryPaths.push(uploadDirectory);
    const legacy = path.join(uploadDirectory, "legacy-report.pdf");
    const encrypted = path.join(uploadDirectory, "already-secured.pdf");
    fs.writeFileSync(legacy, "legacy report");
    fs.writeFileSync(encrypted, "secured report");
    await encryptFileWithHeader(encrypted);

    expect(await migrateLegacyUploads(uploadDirectory)).toBe(1);
    expect(await isEncryptedUpload(legacy)).toBe(true);
    expect(await isEncryptedUpload(encrypted)).toBe(true);
  });
});

function createResponse() {
  const written: Buffer[] = [];
  return {
    written,
    headers: {} as Record<string, string | number>,
    status: () => ({ json: () => undefined }),
    setHeader(name: string, value: string | number) {
      this.headers[name] = value;
    },
    write(chunk: Buffer) {
      written.push(chunk);
      return true;
    },
    end(chunk?: Buffer) {
      if (chunk) written.push(chunk);
    },
  };
}