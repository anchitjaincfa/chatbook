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

const { readRunCookieMock } = vi.hoisted(() => ({ readRunCookieMock: vi.fn() }));
vi.mock("../run/_shared/run-cookie", () => ({ readRunCookie: readRunCookieMock }));

const { POST } = await import("./route");
const { RunBudgetError } = await import("../../../lib/server/run-budget");

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/reduce", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

const VALID_TICKET = { runId: "run-1", sessionHash: "hash-1" };

function occurrence(id: string, motif: string): unknown {
  return {
    id,
    chunkIndex: 0,
    motif,
    aliases: [],
    category: "running_joke",
    participantIds: ["Alice"],
    timestampRange: ["2026-01-01T00:00:00.000Z", "2026-01-01T00:01:00.000Z"],
    neutralSummary: "Something happened.",
    evidenceMessageIds: ["m_00000_deadbeef"],
    sensitivity: { tags: [], confidence: 0.9 },
  };
}

describe("POST /api/reduce", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 invalid_request for a malformed body", async () => {
    const res = await POST(makeRequest({ occurrences: [] }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("invalid_request");
  });

  it("returns 401 run_not_found when the cb_run cookie is missing/invalid", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(null);

    const res = await POST(makeRequest({ occurrences: [occurrence("o1", "a joke")] }));
    expect(res.status).toBe(401);
    expect(consumeRunBudgetMock).not.toHaveBeenCalled();
  });

  it("returns budget_exceeded (402) when consumeRunBudget throws", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockRejectedValue(new RunBudgetError("budget_exceeded", "exhausted"));

    const res = await POST(makeRequest({ occurrences: [occurrence("o1", "a joke")] }));
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body.error.code).toBe("budget_exceeded");
  });

  it("returns an empty cluster list (no model call needed) when no occurrences share a motif", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});

    const res = await POST(makeRequest({ occurrences: [occurrence("o1", "a wildly unique motif")] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ clusters: [] });
    expect(consumeRunBudgetMock).toHaveBeenCalledWith(VALID_TICKET.runId, VALID_TICKET.sessionHash, expect.any(Number), 0);
  });

  it("deterministically clusters two occurrences sharing the same motif without a model call", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});

    const res = await POST(
      makeRequest({
        occurrences: [occurrence("o1", "Godfather Bowl rivalry"), occurrence("o2", "Godfather Bowl rivalry")],
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.clusters).toHaveLength(1);
    expect(body.clusters[0].occurrenceIds.sort()).toEqual(["o1", "o2"]);
  });
});
