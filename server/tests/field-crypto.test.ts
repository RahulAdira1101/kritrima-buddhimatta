import { describe, expect, it } from "vitest";
import { decryptJson, decryptText, encryptJson, encryptText } from "../fieldCrypto.js";

describe("patient data field encryption", () => {
  it("stores text as ciphertext and restores it exactly", () => {
    const plaintext = "Patient Asha Patel — haemoglobin: 8.2 g/dL";
    const encrypted = encryptText(plaintext);

    expect(encrypted).toMatch(/^enc:/);
    expect(encrypted).not.toContain("Asha Patel");
    expect(decryptText(encrypted)).toBe(plaintext);
  });

  it("uses a fresh IV for every encryption operation", () => {
    const first = encryptText("same sensitive record");
    const second = encryptText("same sensitive record");

    expect(first).not.toBe(second);
    expect(decryptText(first)).toBe("same sensitive record");
    expect(decryptText(second)).toBe("same sensitive record");
  });

  it("stores JSONB in an encrypted envelope and restores it exactly", () => {
    const analysis = {
      patientName: "Asha Patel",
      findings: [{ parameter: "Haemoglobin", status: "warning" }],
    };
    const encrypted = encryptJson(analysis);

    expect(encrypted).toHaveProperty("_enc");
    expect(JSON.stringify(encrypted)).not.toContain("Asha Patel");
    expect(decryptJson(encrypted)).toEqual(analysis);
  });

  it("coerces a numeric value (e.g. patient age) to a string before encrypting", () => {
    const encrypted = encryptText(30 as unknown as string);

    expect(encrypted).toMatch(/^enc:/);
    expect(decryptText(encrypted)).toBe("30");
  });

  it("continues to read legacy unencrypted values", () => {
    expect(decryptText("legacy patient name")).toBe("legacy patient name");
    expect(decryptJson({ legacy: true })).toEqual({ legacy: true });
  });
});