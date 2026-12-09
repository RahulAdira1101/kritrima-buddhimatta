/**
 * Field-level AES-256-GCM encryption for sensitive patient data stored in PostgreSQL.
 *
 * Encryption is keyed by the FIELD_ENCRYPTION_KEY environment variable.
 * The application fails closed when the variable is absent: sensitive data is
 * never silently written as plaintext.
 *
 * Cipher text is encoded as:
 *   enc:<base64( iv[12] || authTag[16] || ciphertext )>
 *
 * For JSONB columns the cipher text is wrapped in a plain JSON object so that
 * PostgreSQL's JSONB type is satisfied:
 *   { "_enc": "<base64>" }
 *
 * Legacy plaintext values are detected by the absence of the enc: prefix /
 * _enc key and returned as-is, so existing rows continue to work after the
 * key is introduced.
 */

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;
const PREFIX = "enc:";
const SALT = "kt-health-field-v1"; // stable, non-secret derivation salt

let _derivedKey: Buffer | null = null;

function getKey(): Buffer {
  const secret = process.env.FIELD_ENCRYPTION_KEY;
  if (!secret) {
    throw new Error(
      "FIELD_ENCRYPTION_KEY must be configured before sensitive patient data can be stored."
    );
  }
  if (!_derivedKey) {
    _derivedKey = scryptSync(secret, SALT, 32);
  }
  return _derivedKey;
}

// ── Text fields ──────────────────────────────────────────────────────────────

/**
 * Encrypt a value using AES-256-GCM.
 * Accepts non-string primitives (e.g. a numeric patient age coming from
 * upstream AI extraction) and coerces them to a string before encrypting,
 * since the underlying cipher API only operates on strings/Buffers.
 */
export function encryptText(
  value: string | number | boolean | null | undefined
): string | null | undefined {
  if (value == null) return value;
  const stringValue = typeof value === "string" ? value : String(value);
  const key = getKey();

  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(stringValue, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, tag, ciphertext]);
  return PREFIX + combined.toString("base64");
}

/**
 * Decrypt a string value previously produced by encryptText.
 * Falls back to the raw value for legacy unencrypted records.
 */
export function decryptText(value: string | null | undefined): string | null | undefined {
  if (value == null) return value;
  if (!value.startsWith(PREFIX)) return value; // legacy plaintext
  const key = getKey();
  try {
    const buf = Buffer.from(value.slice(PREFIX.length), "base64");
    const iv = buf.subarray(0, IV_LEN);
    const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const ciphertext = buf.subarray(IV_LEN + TAG_LEN);
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return decipher.update(ciphertext) + decipher.final("utf8");
  } catch {
    return value; // corrupt or wrong key — surface raw value rather than crash
  }
}

// ── JSONB fields ─────────────────────────────────────────────────────────────

/** Encrypt a JSON-serialisable value using AES-256-GCM. */
export function encryptJson(data: unknown): unknown {
  if (data == null) return data;
  const key = getKey();
  const plaintext = JSON.stringify(data);
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, tag, ciphertext]);
  return { _enc: combined.toString("base64") };
}

/**
 * Decrypt a JSONB value previously produced by encryptJson.
 * Falls back to the raw value for legacy unencrypted records.
 */
export function decryptJson(data: unknown): unknown {
  if (data == null) return data;
  // Detect encrypted wrapper
  if (
    typeof data === "object" &&
    !Array.isArray(data) &&
    "_enc" in (data as object) &&
    typeof (data as Record<string, unknown>)["_enc"] === "string"
  ) {
    const key = getKey();
    try {
      const buf = Buffer.from((data as Record<string, unknown>)["_enc"] as string, "base64");
      const iv = buf.subarray(0, IV_LEN);
      const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
      const ciphertext = buf.subarray(IV_LEN + TAG_LEN);
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);
      const plaintext = decipher.update(ciphertext) + decipher.final("utf8");
      return JSON.parse(plaintext);
    } catch {
      return data; // corrupt or wrong key
    }
  }
  return data; // legacy plaintext JSONB
}
