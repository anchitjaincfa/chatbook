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

const { extractOccurrencesMock } = vi.hoisted(() => ({ extractOccurrencesMock: vi.fn() }));
vi.mock("../../../lib/pipeline/ledger", () => ({ extractOccurrences: extractOccurrencesMock }));

const { readRunCookieMock } = vi.hoisted(() => ({ readRunCookieMock: vi.fn() }));
vi.mock("../run/_shared/run-cookie", () => ({ readRunCookie: readRunCookieMock }));

const { POST } = await import("./route");
const { RunBudgetError } = await import("../../../lib/server/run-budget");

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/map", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

const VALID_TICKET = { runId: "run-1", sessionHash: "hash-1" };

const VALID_MESSAGE = {
  id: "m_00000_deadbeef",
  index: 0,
  timestamp: "2026-01-01T00:00:00.000Z",
  sender: "Alice",
  text: "hello world",
};

const VALID_BODY = {
  chunk: { chunkIndex: 0, messageIds: [VALID_MESSAGE.id], overlapMessageIds: [] },
  messages: [VALID_MESSAGE],
};

describe("POST /api/map", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 invalid_request for a malformed body", async () => {
    const res = await POST(makeRequest({ nope: true }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("invalid_request");
    expect(extractOccurrencesMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_request for unparsable JSON", async () => {
    const req = new Request("http://localhost/api/map", { method: "POST", body: "not json" });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 401 run_not_found when the cb_run cookie is missing/invalid", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(null);

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe("run_not_found");
    expect(consumeRunBudgetMock).not.toHaveBeenCalled();
  });

  it("returns budget_exceeded (402) and never calls the model when consumeRunBudget throws", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockRejectedValue(new RunBudgetError("budget_exceeded", "This run has exhausted its budget."));

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body.error.code).toBe("budget_exceeded");
    expect(extractOccurrencesMock).not.toHaveBeenCalled();
  });

  it("charges budget with addChunks=1 and returns a valid MapResponse on success", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});
    extractOccurrencesMock.mockResolvedValue({
      ledger: { occurrences: [] },
      usage: { calls: 1, inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      droppedInvalidCount: 0,
    });

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ chunkIndex: 0, occurrences: [] });
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    expect(consumeRunBudgetMock).toHaveBeenCalledWith(
      VALID_TICKET.runId,
      VALID_TICKET.sessionHash,
      expect.any(Number),
      1
    );
    expect(extractOccurrencesMock).toHaveBeenCalledWith(
      VALID_BODY.chunk,
      [expect.objectContaining({ id: VALID_MESSAGE.id, text: VALID_MESSAGE.text })]
    );
  });

  it("maps a model failure to upstream_error (502)", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});
    const { PipelineModelError } = await import("../../../lib/pipeline/model-client");
    extractOccurrencesMock.mockRejectedValue(new PipelineModelError("ledger", "boom"));

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error.code).toBe("upstream_error");
  });
});
