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

const { composeBookMock } = vi.hoisted(() => ({ composeBookMock: vi.fn() }));
vi.mock("../../../lib/pipeline/compose", () => ({ composeBook: composeBookMock }));

const { readRunCookieMock } = vi.hoisted(() => ({ readRunCookieMock: vi.fn() }));
vi.mock("../run/_shared/run-cookie", () => ({ readRunCookie: readRunCookieMock }));

const { POST } = await import("./route");
const { RunBudgetError } = await import("../../../lib/server/run-budget");
const { PipelineModelError } = await import("../../../lib/pipeline/model-client");
// Reuse the frozen, schema-valid fixture (also used by src/app/api/pdf/sample/route.ts) as a stand-in
// "book" for a mocked composeBook, since ComposeResponseSchema.parse validates against the full,
// strict BookDocumentSchema and a hand-rolled minimal object won't pass.
const fixtureBookJson = (await import("../../../fixtures/fantasy-football/book.json")).default;

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/compose", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

const VALID_TICKET = { runId: "run-1", sessionHash: "hash-1" };

const VALID_BODY = {
  occurrences: [],
  clusters: [],
  verifiedCallbacks: [],
  people: [],
  messages: [],
  sourceMeta: { digest: "whatsapp-txt:1:2026-01-01T00:00:00.000Z", messageCount: 1, dateRange: ["2026-01-01T00:00:00.000Z", "2026-01-01T00:01:00.000Z"] },
};

describe("POST /api/compose", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 invalid_request for a malformed body", async () => {
    const res = await POST(makeRequest({ occurrences: "nope" }));
    expect(res.status).toBe(400);
  });

  it("returns 401 run_not_found when the cb_run cookie is missing/invalid", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(null);

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(401);
    expect(consumeRunBudgetMock).not.toHaveBeenCalled();
  });

  it("returns budget_exceeded (402) when consumeRunBudget throws, before composeBook is called", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockRejectedValue(new RunBudgetError("budget_exceeded", "exhausted"));

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(402);
    expect(composeBookMock).not.toHaveBeenCalled();
  });

  it("passes an empty messagesById map to composeBook (documented contract-gap workaround) and returns its book on success", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});
    composeBookMock.mockResolvedValue({
      book: fixtureBookJson,
      withheld: [],
      usage: { calls: 1, inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.book.metadata.title).toBe(fixtureBookJson.metadata.title);

    const callArg = composeBookMock.mock.calls[0][0];
    expect(callArg.messagesById).toBeInstanceOf(Map);
    expect(callArg.messagesById.size).toBe(0);

    // best-effort final bookkeeping call, addUsdCents=0/addChunks=0, must not block the response
    expect(consumeRunBudgetMock).toHaveBeenCalledWith(VALID_TICKET.runId, VALID_TICKET.sessionHash, 0, 0);
  });

  it("maps a PipelineModelError from composeBook to upstream_error (502)", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});
    composeBookMock.mockRejectedValue(new PipelineModelError("compose", "boom"));

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error.code).toBe("upstream_error");
  });

  it("maps a guard-failure Error from composeBook to internal_error (500)", async () => {
    cookiesMock.mockResolvedValue({ get: () => undefined, set: vi.fn() });
    readRunCookieMock.mockResolvedValue(VALID_TICKET);
    consumeRunBudgetMock.mockResolvedValue({});
    composeBookMock.mockRejectedValue(new Error("compose: no non-excluded occurrences available to build a book from."));

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.code).toBe("internal_error");
  });
});
