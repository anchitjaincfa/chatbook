import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "server-only" throws unless imported through Next's server bundler; stub it for the plain-Node
// Vitest environment (scoped to this test file only).
vi.mock("server-only", () => ({}));

const { logEvent, noStoreHeaders } = await import("./safe-log");

describe("logEvent", () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  function loggedPayload(): Record<string, unknown> {
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const [line] = consoleSpy.mock.calls[0] as [string];
    return JSON.parse(line);
  }

  it("logs the minimal allowed shape", () => {
    logEvent({ stage: "map", status: "ok" });
    expect(loggedPayload()).toEqual({ stage: "map", status: "ok" });
  });

  it("logs all allowlisted fields when provided", () => {
    logEvent({
      stage: "reduce",
      status: "error",
      durationMs: 120,
      tokenCount: 4500,
      usdCents: 3,
      errorCode: "upstream_error",
    });
    expect(loggedPayload()).toEqual({
      stage: "reduce",
      status: "error",
      durationMs: 120,
      tokenCount: 4500,
      usdCents: 3,
      errorCode: "upstream_error",
    });
  });

  it("strips extra fields injected via an `as any` bypass at runtime", () => {
    const sneaky = {
      stage: "compose",
      status: "ok",
      // Not part of LogEvent — only reachable by bypassing the type system.
      chatContent: "the actual private message text",
      requestBody: { secret: "leaked" },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    logEvent(sneaky as any);
    const payload = loggedPayload();
    expect(payload).toEqual({ stage: "compose", status: "ok" });
    expect(payload).not.toHaveProperty("chatContent");
    expect(payload).not.toHaveProperty("requestBody");
  });

  it("drops a non-string stage smuggled in via `as any` and does not log", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    logEvent({ stage: 123, status: "ok" } as any);
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it("drops an invalid status value and does not log", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    logEvent({ stage: "map", status: "weird" } as any);
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it("drops a non-numeric durationMs field but still logs the rest", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    logEvent({ stage: "map", status: "ok", durationMs: "fast" } as any);
    expect(loggedPayload()).toEqual({ stage: "map", status: "ok" });
  });
});

describe("noStoreHeaders", () => {
  it("returns a Cache-Control: no-store header", () => {
    expect(noStoreHeaders()).toEqual({ "Cache-Control": "no-store" });
  });
});
