import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createRunToken, verifyRunToken, ttlSecondsFromExpiresAt, setRunCookie, readRunCookie, RUN_COOKIE_NAME } =
  await import("./run-cookie");

const ORIGINAL_SECRET = process.env.SESSION_SECRET;

describe("run-cookie", () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = "test-secret-at-least-32-bytes-long!!";
  });

  afterEach(() => {
    process.env.SESSION_SECRET = ORIGINAL_SECRET;
  });

  it("round-trips a signed token through createRunToken/verifyRunToken", async () => {
    const token = await createRunToken({ runId: "run-abc", sessionHash: "hash-123" }, 60);
    const payload = await verifyRunToken(token);
    expect(payload).toEqual({ runId: "run-abc", sessionHash: "hash-123" });
  });

  it("returns null (never throws) for a garbage token", async () => {
    await expect(verifyRunToken("not-a-real-jwt")).resolves.toBeNull();
  });

  it("returns null for a token signed with a different secret", async () => {
    const token = await createRunToken({ runId: "run-abc", sessionHash: "hash-123" }, 60);
    process.env.SESSION_SECRET = "a-totally-different-secret-value!!!";
    await expect(verifyRunToken(token)).resolves.toBeNull();
  });

  it("throws a clear error when SESSION_SECRET is missing", async () => {
    delete process.env.SESSION_SECRET;
    await expect(createRunToken({ runId: "run-abc", sessionHash: "hash-123" }, 60)).rejects.toThrow(
      /SESSION_SECRET/
    );
  });

  describe("ttlSecondsFromExpiresAt", () => {
    it("returns whole seconds remaining for a future timestamp", () => {
      const future = new Date(Date.now() + 10_000).toISOString();
      const ttl = ttlSecondsFromExpiresAt(future);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(10);
    });

    it("falls back to 1800s for an already-expired timestamp", () => {
      const past = new Date(Date.now() - 10_000).toISOString();
      expect(ttlSecondsFromExpiresAt(past)).toBe(30 * 60);
    });

    it("falls back to 1800s for an unparseable timestamp", () => {
      expect(ttlSecondsFromExpiresAt("not-a-date")).toBe(30 * 60);
    });
  });

  describe("setRunCookie / readRunCookie", () => {
    it("writes a cookie that readRunCookie can read back", async () => {
      const store = new Map<string, string>();
      const fakeCookieStore = {
        set: (name: string, value: string) => store.set(name, value),
        get: (name: string) => (store.has(name) ? { value: store.get(name)! } : undefined),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any;

      await setRunCookie(fakeCookieStore, { runId: "run-xyz", sessionHash: "hash-xyz" }, 60);
      expect(store.has(RUN_COOKIE_NAME)).toBe(true);

      const payload = await readRunCookie(fakeCookieStore);
      expect(payload).toEqual({ runId: "run-xyz", sessionHash: "hash-xyz" });
    });

    it("readRunCookie returns null when no cookie is set", async () => {
      const fakeCookieStore = {
        get: () => undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any;
      await expect(readRunCookie(fakeCookieStore)).resolves.toBeNull();
    });
  });
});
