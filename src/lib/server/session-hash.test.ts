import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "server-only" throws unless imported through Next's server bundler; stub it for the plain-Node
// Vitest environment (scoped to this test file only).
vi.mock("server-only", () => ({}));

const { hashSessionId } = await import("./session-hash");

describe("hashSessionId", () => {
  const originalSecret = process.env.SESSION_SECRET;

  beforeEach(() => {
    process.env.SESSION_SECRET = "test-secret-at-least-32-bytes-long!!";
  });

  afterEach(() => {
    process.env.SESSION_SECRET = originalSecret;
  });

  it("is deterministic for the same session id and secret", () => {
    const a = hashSessionId("session-123");
    const b = hashSessionId("session-123");
    expect(a).toBe(b);
  });

  it("produces different hashes for different session ids", () => {
    const a = hashSessionId("session-123");
    const b = hashSessionId("session-456");
    expect(a).not.toBe(b);
  });

  it("returns a 64-char lowercase hex string (SHA-256 digest)", () => {
    const hash = hashSessionId("session-123");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("never returns the raw session id", () => {
    const hash = hashSessionId("session-123");
    expect(hash).not.toContain("session-123");
  });

  it("changes when the secret changes (key-dependent, not just a plain hash)", () => {
    const a = hashSessionId("session-123");
    process.env.SESSION_SECRET = "a-completely-different-secret-value";
    const b = hashSessionId("session-123");
    expect(a).not.toBe(b);
  });

  it("throws a clear error when SESSION_SECRET is missing", () => {
    delete process.env.SESSION_SECRET;
    expect(() => hashSessionId("session-123")).toThrow(/SESSION_SECRET/);
  });
});
