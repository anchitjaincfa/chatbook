import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ORIGINAL_SESSION_SECRET = process.env.SESSION_SECRET;

const { cookiesMock } = vi.hoisted(() => ({ cookiesMock: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));

const { checkGlobalDailyBudgetMock } = vi.hoisted(() => ({ checkGlobalDailyBudgetMock: vi.fn() }));
vi.mock("../../../../lib/server/circuit-breaker", () => ({ checkGlobalDailyBudget: checkGlobalDailyBudgetMock }));

const { reserveRunMock } = vi.hoisted(() => ({ reserveRunMock: vi.fn() }));
vi.mock("../../../../lib/server/run-budget", async () => {
  const actual = await vi.importActual<typeof import("../../../../lib/server/run-budget")>(
    "../../../../lib/server/run-budget"
  );
  return { ...actual, reserveRun: reserveRunMock };
});

const { getOrCreateSessionIdMock, setSessionCookieMock } = vi.hoisted(() => ({
  getOrCreateSessionIdMock: vi.fn(),
  setSessionCookieMock: vi.fn(),
}));
vi.mock("../../../../lib/server/session", () => ({
  getOrCreateSessionId: getOrCreateSessionIdMock,
  setSessionCookie: setSessionCookieMock,
}));

vi.mock("../../../../lib/server/session-hash", () => ({ hashSessionId: (id: string) => `hashed-${id}` }));

const { POST } = await import("./route");
const { RunBudgetError } = await import("../../../../lib/server/run-budget");

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/run/start", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

function fakeCookieStore() {
  const store = new Map<string, string>();
  return {
    get: (name: string) => (store.has(name) ? { value: store.get(name)! } : undefined),
    set: vi.fn((name: string, value: string) => store.set(name, value)),
  };
}

const VALID_BODY = { estimatedChunks: 3, estimatedInputTokens: 12_000 };

describe("POST /api/run/start", () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = "test-secret-at-least-32-bytes-long!!";
  });

  afterEach(() => {
    vi.clearAllMocks();
    process.env.SESSION_SECRET = ORIGINAL_SESSION_SECRET;
  });

  it("returns 400 invalid_request for a malformed body", async () => {
    const res = await POST(makeRequest({ estimatedChunks: -1 }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("invalid_request");
    expect(checkGlobalDailyBudgetMock).not.toHaveBeenCalled();
  });

  it("returns 429 rate_limited when the global daily budget is exhausted", async () => {
    checkGlobalDailyBudgetMock.mockResolvedValue({ ok: false, spentUsdCents: 1000, capUsdCents: 1000 });

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error.code).toBe("rate_limited");
    expect(reserveRunMock).not.toHaveBeenCalled();
  });

  it("maps a RunBudgetError from reserveRun to its ApiErrorSchema code/status", async () => {
    checkGlobalDailyBudgetMock.mockResolvedValue({ ok: true, spentUsdCents: 0, capUsdCents: 1000 });
    const store = fakeCookieStore();
    cookiesMock.mockResolvedValue(store);
    getOrCreateSessionIdMock.mockResolvedValue({ sessionId: "session-abc", isNew: true });
    reserveRunMock.mockRejectedValue(new RunBudgetError("rate_limited", "Daily run limit reached for this session."));

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error.code).toBe("rate_limited");
    expect(setSessionCookieMock).not.toHaveBeenCalled();
  });

  it("on success: reserves a scaled-down budget, sets both cookies, and returns {runId, expiresAt}", async () => {
    checkGlobalDailyBudgetMock.mockResolvedValue({ ok: true, spentUsdCents: 0, capUsdCents: 1000 });
    const store = fakeCookieStore();
    cookiesMock.mockResolvedValue(store);
    getOrCreateSessionIdMock.mockResolvedValue({ sessionId: "session-abc", isNew: true });
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    reserveRunMock.mockResolvedValue({
      runId: "run-123",
      maxInputTokens: 15_000,
      maxChunks: 4,
      maxUsdCents: 10,
      consumedUsdCents: 0,
      consumedChunks: 0,
      expiresAt,
    });

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ runId: "run-123", expiresAt });
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    expect(reserveRunMock).toHaveBeenCalledWith(
      "hashed-session-abc",
      expect.objectContaining({ maxChunks: expect.any(Number), maxInputTokens: expect.any(Number), maxUsdCents: expect.any(Number) })
    );
    // budget passed to reserveRun should be scaled down from DEFAULT_RUN_BUDGET for this small estimate
    const passedBudget = reserveRunMock.mock.calls[0][1];
    expect(passedBudget.maxChunks).toBeLessThan(20);

    expect(setSessionCookieMock).toHaveBeenCalledWith(store, "session-abc");
    expect(store.set).toHaveBeenCalledWith("cb_run", expect.any(String), expect.objectContaining({ httpOnly: true }));
  });
});
