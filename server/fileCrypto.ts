/**
 * AES-256-GCM encryption for uploaded medical-report files.
 *
 * Files are encrypted before reaching persistent storage. The on-disk format
 * is a versioned binary envelope:
 *   "KTH1" | IV (12 bytes) | authentication tag (16 bytes) | ciphertext
 */

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
const MAGIC = Buffer.from("KTH1");
const IV_LEN = 12;
const TAG_LEN = 16;
const SALT = "kt-health-file-v1";

let derivedKey: Buffer | null = null;

function getKey(): Buffer {
  const secret = process.env.FIELD_ENCRYPTION_KEY;
  if (!secret) {
    throw new Error(
      "FIELD_ENCRYPTION_KEY must be configured before medical report files can be stored."
    );
  }
  if (!derivedKey) derivedKey = scryptSync(secret, SALT, 32);
  return derivedKey;
}

/**
 * Writes a decrypted, authenticated response. The authentication tag is kept
 * at the end of the envelope to allow the file itself to remain streamable.
 */
export async function sendDecryptedFile(
  encryptedPath: string,
  res: { status: (code: number) => { json: (body: object) => unknown }; setHeader: (name: string, value: string | number) => void; end: () => void; write: (chunk: Buffer) => boolean }
): Promise<void> {
  const handle = await fs.promises.open(encryptedPath, "r");
  try {
    const { size } = await handle.stat();
    if (size < MAGIC.length + IV_LEN + TAG_LEN) throw new Error("Encrypted upload is invalid.");

    const header = Buffer.alloc(MAGIC.length + IV_LEN);
    await handle.read(header, 0, header.length, 0);
    if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Unrecognized encrypted upload.");

    const tag = Buffer.alloc(TAG_LEN);
    await handle.read(tag, 0, TAG_LEN, size - TAG_LEN);

    const decipher = createDecipheriv("aes-256-gcm", getKey(), header.subarray(MAGIC.length));
    decipher.setAuthTag(tag);
    const ciphertextLength = size - header.length - TAG_LEN;
    const ciphertext = Buffer.alloc(ciphertextLength);
    await handle.read(ciphertext, 0, ciphertextLength, header.length);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    res.setHeader("Content-Length", plaintext.length);
    res.write(plaintext);
    res.end();
  } finally {
    await handle.close();
  }
}

/** True when the file begins with the current encrypted-upload envelope. */
export async function isEncryptedUpload(filePath: string): Promise<boolean> {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const header = Buffer.alloc(MAGIC.length);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    return bytesRead === MAGIC.length && header.equals(MAGIC);
  } finally {
    await handle.close();
  }
}

/**
 * Returns plaintext contents for a legacy upload so it can be served once and
 * migrated in place. This exists only to keep historical reports accessible
 * after rollout; new uploads never use this path.
 */
export async function readLegacyUpload(filePath: string): Promise<Buffer> {
  return fs.promises.readFile(filePath);
}

export async function encryptFileWithHeader(plaintextPath: string): Promise<void> {
  const encryptedPath = `${plaintextPath}.enc`;
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  try {
    await fs.promises.writeFile(encryptedPath, Buffer.concat([MAGIC, iv]), { flag: "wx" });
    const plaintext = await fs.promises.readFile(plaintextPath);
    await fs.promises.appendFile(encryptedPath, Buffer.concat([cipher.update(plaintext), cipher.final()]));
    await fs.promises.appendFile(encryptedPath, cipher.getAuthTag());
    await fs.promises.rename(encryptedPath, plaintextPath);
  } catch (error) {
    await fs.promises.unlink(encryptedPath).catch(() => undefined);
    throw error;
  }
}

/** Encrypt all legacy report files in a persistent upload directory at startup. */
export async function migrateLegacyUploads(uploadsDir: string): Promise<number> {
  await fs.promises.mkdir(uploadsDir, { recursive: true });
  const entries = await fs.promises.readdir(uploadsDir, { withFileTypes: true });
  let migrated = 0;
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.endsWith(".enc")) continue;
    const filePath = `${uploadsDir}/${entry.name}`;
    if (!await isEncryptedUpload(filePath)) {
      await encryptFileWithHeader(filePath);
      migrated += 1;
    }
  }
  return migrated;
}