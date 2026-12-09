import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), send: vi.fn(), receipt: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    domains = { list: mocks.list, get: mocks.get };
    emails = { send: mocks.send, get: mocks.receipt };
  },
}));
import { retentionDeliveryEvent, retentionSenderReadiness, sendRetentionWarning } from "../privacy/retentionMailer.js";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "synthetic-test-key");
  vi.stubEnv("RESEND_FROM_EMAIL", "Notice <notice@example.invalid>");
  mocks.list.mockResolvedValue({ data: { data: [{ id: "synthetic-domain", name: "example.invalid" }] } });
  mocks.get.mockResolvedValue({ data: { status: "verified", capabilities: { sending: "enabled" }, open_tracking: false, click_tracking: false } });
});
afterEach(() => vi.unstubAllEnvs());

describe("retention sender and receipt gates", () => {
  it.each(["", "onboarding@resend.dev", "Name <onboarding@resend.dev>", "bad\nsender@example.invalid"])("rejects missing/shared/unsafe sender: %s", async (from) => {
    vi.stubEnv("RESEND_FROM_EMAIL", from);
    expect((await retentionSenderReadiness()).ready).toBe(false);
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("requires verified sending capability, not just a listed domain", async () => {
    mocks.get.mockResolvedValue({ data: { status: "pending", capabilities: { sending: "enabled" } } });
    expect((await retentionSenderReadiness()).ready).toBe(false);
  });
  it("fails closed if verification permissions are missing", async () => {
    mocks.list.mockResolvedValue({ error: { name: "restricted_api_key" } });
    expect((await retentionSenderReadiness()).ready).toBe(false);
  });
  it("blocks tracking-enabled mail and accepts verified tracking-free configuration", async () => {
    expect((await retentionSenderReadiness()).ready).toBe(true);
    mocks.get.mockResolvedValue({ data: { status: "verified", capabilities: { sending: "enabled" }, open_tracking: true, click_tracking: false } });
    expect((await retentionSenderReadiness()).ready).toBe(false);
  });
  it("never treats SDK 2xx error payloads as accepted mail", async () => {
    mocks.send.mockResolvedValue({ error: { name: "validation_error" } });
    await expect(sendRetentionWarning("synthetic@example.invalid", "notice@example.invalid", "2026-12-01", "synthetic-attempt")).rejects.toThrow("not_accepted");
  });
  it("sends a minimal notice with a stable per-attempt idempotency key", async () => {
    mocks.send.mockResolvedValue({ data: { id: "synthetic-message" } });
    expect(await sendRetentionWarning("synthetic@example.invalid", "notice@example.invalid", "2026-12-01", "synthetic-attempt")).toBe("synthetic-message");
    const [body, options] = mocks.send.mock.calls[0];
    expect(options.idempotencyKey).toBe("synthetic-attempt");
    expect(body.html).toBeUndefined();
    expect(body.text).toContain("30 full days after confirmed delivery");
    expect(body.text).toContain("currently disabled");
    expect(body.text).not.toMatch(/diagnosis|patient name|https?:\/\//i);
  });
  it("does not invent a delivery event after a lookup failure", async () => {
    mocks.receipt.mockResolvedValue({ error: { name: "not_found" } });
    await expect(retentionDeliveryEvent("synthetic-message")).rejects.toThrow("unavailable");
  });
});
