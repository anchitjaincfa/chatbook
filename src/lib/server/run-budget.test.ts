import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunBudget } from "@/contracts/pipeline";

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));

// "server-only" throws unless imported through Next's server bundler; stub it for the plain-Node
// Vitest environment (scoped to this test file only).
vi.mock("server-only", () => ({}));

vi.mock("./supabase-client", () => ({
  getSupabaseServerClient: () => ({ rpc: rpcMock }),
}));

// Imported after the mock so run-budget.ts picks up the mocked getSupabaseServerClient.
const { reserveRun, consumeRunBudget, RunBudgetError } = await import("./run-budget");

const BUDGET: RunBudget = { maxInputTokens: 150_000, maxChunks: 20, maxUsdCents: 125 };

const DEMO_RUN_ROW = {
  id: "run-abc",
  created_at: "2026-08-23T00:00:00.000Z",
  expires_at: "2026-08-23T00:30:00.000Z",
  session_hash: "deadbeef",
  status: "reserved",
  max_input_tokens: 150_000,
  max_chunks: 20,
  max_usd_cents: 125,
  consumed_usd_cents: 0,
  consumed_chunks: 0,
};

describe("reserveRun", () => {
  afterEach(() => {
    rpcMock.mockReset();
  });

  it("maps a successful RPC response to a RunTicket", async () => {
    rpcMock.mockResolvedValueOnce({ data: DEMO_RUN_ROW, error: null });
    const ticket = await reserveRun("hash123", BUDGET);
    expect(ticket).toEqual({
      runId: "run-abc",
      maxInputTokens: 150_000,
      maxChunks: 20,
      maxUsdCents: 125,
      consumedUsdCents: 0,
      consumedChunks: 0,
      expiresAt: "2026-08-23T00:30:00.000Z",
    });
    expect(rpcMock).toHaveBeenCalledWith("chatbook_reserve_run", {
      p_session_hash: "hash123",
      p_max_input_tokens: 150_000,
      p_max_chunks: 20,
      p_max_usd_cents: 125,
    });
  });

  it("maps a rate_limited: daily_cap_exceeded error to RunBudgetError code rate_limited", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: "rate_limited: daily_cap_exceeded" },
    });
    await expect(reserveRun("hash123", BUDGET)).rejects.toMatchObject({
      code: "rate_limited",
    });
  });

  it("throws a RunBudgetError instance (not a generic Error) on failure", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "rate_limited: daily_cap_exceeded" } });
    await expect(reserveRun("hash123", BUDGET)).rejects.toBeInstanceOf(RunBudgetError);
  });

  it("maps an unrecognized error message to upstream_error", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "connection reset" } });
    await expect(reserveRun("hash123", BUDGET)).rejects.toMatchObject({ code: "upstream_error" });
  });

  it("maps a missing row (no error, no data) to internal_error", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: null });
    await expect(reserveRun("hash123", BUDGET)).rejects.toMatchObject({ code: "internal_error" });
  });
});

describe("consumeRunBudget", () => {
  afterEach(() => {
    rpcMock.mockReset();
  });

  it("maps a successful RPC response to a RunTicket", async () => {
    rpcMock.mockResolvedValueOnce({
      data: { ...DEMO_RUN_ROW, status: "consuming", consumed_usd_cents: 5, consumed_chunks: 1 },
      error: null,
    });
    const ticket = await consumeRunBudget("run-abc", "hash123", 5, 1);
    expect(ticket.consumedUsdCents).toBe(5);
    expect(ticket.consumedChunks).toBe(1);
    expect(rpcMock).toHaveBeenCalledWith("chatbook_consume_run_budget", {
      p_run_id: "run-abc",
      p_session_hash: "hash123",
      p_add_usd_cents: 5,
      p_add_chunks: 1,
    });
  });

  it.each([
    ["run_not_found", "run_not_found"],
    ["run_expired", "run_expired"],
    ["budget_exceeded: max_usd_cents reached", "budget_exceeded"],
  ] as const)("maps %s error message to code %s", async (message, code) => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message } });
    await expect(consumeRunBudget("run-abc", "hash123", 1, 1)).rejects.toMatchObject({ code });
  });
});
