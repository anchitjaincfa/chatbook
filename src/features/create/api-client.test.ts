import { afterEach, describe, expect, it, vi } from "vitest";
import { friendlyRunErrorMessage, postJson } from "./api-client";

describe("postJson", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves with data on a 2xx JSON response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ hello: "world" }), { status: 200 }))
    );
    const result = await postJson<{ hello: string }>("/api/thing", { a: 1 });
    expect(result).toEqual({ ok: true, data: { hello: "world" } });
  });

  it("returns a network_error result when fetch throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      })
    );
    const result = await postJson("/api/thing", {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("network_error");
  });

  it("parses a well-formed ApiErrorSchema body on a non-2xx response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { code: "budget_exceeded", message: "out of budget" } }), {
            status: 429,
          })
      )
    );
    const result = await postJson("/api/thing", {});
    expect(result).toEqual({ ok: false, error: { code: "budget_exceeded", message: "out of budget" } });
  });

  it("falls back to a generic message when a non-2xx response body isn't JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>not found</html>", { status: 404 }))
    );
    const result = await postJson("/api/thing", {});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("internal_error");
      expect(result.error.message).toContain("404");
    }
  });
});

describe("friendlyRunErrorMessage", () => {
  it("maps known error codes to honest, non-technical copy", () => {
    expect(friendlyRunErrorMessage({ code: "budget_exceeded", message: "x" })).toMatch(/budget/i);
    expect(friendlyRunErrorMessage({ code: "rate_limited", message: "x" })).toMatch(/try again/i);
  });

  it("falls back to the raw message for an unknown code", () => {
    expect(friendlyRunErrorMessage({ code: "something_new", message: "custom message" })).toBe(
      "custom message"
    );
  });
});
