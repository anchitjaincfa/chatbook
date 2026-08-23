import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { cookiesMock } = vi.hoisted(() => ({ cookiesMock: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));

const { consumeRunBudgetMock } = vi.hoisted(() => ({ consumeRunBudgetMock: vi.fn() }));
vi.mock("../../../lib/server/run-budget", async () => {
  const actual = await vi.importActual<typeof import("../../../lib/server/run-budget")>(
    "../../../lib/server/run-budget"
  );
  return { ...actual, consumeRunBudget: consumeRunBudgetMock };
});

const { verifyCallbackMock } = vi.hoisted(() => ({ verifyCallbackMock: vi.fn() }));
vi.mock("../../../lib/pipeline/verify", () => ({ verifyCallback: verifyCallbackMock }));

const { readRunCookieMock } = vi.hoisted(() => ({ readRunCookieMock: vi.fn() }));
vi.mock("../run/_shared/run-cookie", () => ({ readRunCookie: readRunCookieMock }));

const { POST } = await import("./route");
const { RunBudgetError } = await import("../../../lib/server/run-budget");

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/verify", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

const VALID_TICKET = { runId: "run-1", sessionHash: "hash-1" };

const CLUSTER = {
  id: "cl_1",
  motif: "Godfather Bowl rivalry",
  occurrenceIds: ["o1", "o2"],
  earliestOccurrenceId: "o1",
  laterOccurrenceIds: ["o2"],
};

const MESSAGE = {
  id: "m_00000_deadbeef",
  index: 0,
  timestamp: "2026-01-01T00:00:00.000Z",
  sender: "Alice",
  text: "hello world",
};

describe("POST /api/verify", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 invalid_request for a malformed body", async () => {
    const res = await POST(makeRequest({ clusters: [] }));
    expect(res.status).toBe(400);
  });

  it("returns 401 run_not_found when the cb_run cookie is missing/invalid", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(null);

    const res = await POST(makeRequest({ clusters: [CLUSTER], sourceWindows: [] }));
    expect(res.status).toBe(401);
    expect(consumeRunBudgetMock).not.toHaveBeenCalled();
  });

  it("returns budget_exceeded (402) when consumeRunBudget throws, before any verify call", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockRejectedValue(new RunBudgetError("budget_exceeded", "exhausted"));

    const res = await POST(makeRequest({ clusters: [CLUSTER], sourceWindows: [{ clusterId: "cl_1", thenMessages: [MESSAGE], nowMessages: [MESSAGE] }] }));
    expect(res.status).toBe(402);
    expect(verifyCallbackMock).not.toHaveBeenCalled();
  });

  it("skips a cluster with no matching sourceWindows entry (defensive skip, no model call)", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});

    const res = await POST(makeRequest({ clusters: [CLUSTER], sourceWindows: [] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ verifiedCallbacks: [] });
    expect(verifyCallbackMock).not.toHaveBeenCalled();
  });

  it("calls verifyCallback with the separate then/now windows for a matching cluster, and returns its result", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});
    verifyCallbackMock.mockResolvedValue({
      verifiedCallback: {
        clusterId: "cl_1",
        verified: true,
        reason: "Clearly the same joke.",
        thenMessageId: MESSAGE.id,
        nowMessageIds: [MESSAGE.id],
      },
      usage: { calls: 1, inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });

    const res = await POST(makeRequest({ clusters: [CLUSTER], sourceWindows: [{ clusterId: "cl_1", thenMessages: [MESSAGE], nowMessages: [MESSAGE] }] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verifiedCallbacks).toHaveLength(1);
    expect(body.verifiedCallbacks[0].verified).toBe(true);

    expect(verifyCallbackMock).toHaveBeenCalledWith(
      CLUSTER,
      expect.objectContaining({ clusterId: "cl_1", thenWindow: expect.any(Array), nowWindow: expect.any(Array) })
    );
    const [, window] = verifyCallbackMock.mock.calls[0];
    // Zod fills in defaults (attachmentMarkers: [], isSystemMessage: false) during
    // VerifyRequestSchema validation, so the message that reaches verifyCallback is the
    // normalized shape, not the bare MESSAGE fixture literal.
    expect(window.thenWindow).toEqual([{ ...MESSAGE, attachmentMarkers: [], isSystemMessage: false }]);
    expect(window.nowWindow).toEqual([{ ...MESSAGE, attachmentMarkers: [], isSystemMessage: false }]);
  });
});
