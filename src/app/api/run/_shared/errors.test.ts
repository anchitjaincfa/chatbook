import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { apiErrorResponse, runBudgetErrorResponse, missingRunCookieResponse } = await import("./errors");
const { RunBudgetError } = await import("../../../../lib/server/run-budget");

describe("apiErrorResponse", () => {
  it.each([
    ["invalid_request", 400],
    ["budget_exceeded", 402],
    ["run_not_found", 404],
    ["run_expired", 410],
    ["rate_limited", 429],
    ["upstream_error", 502],
    ["internal_error", 500],
  ] as const)("maps code %s to status %d", async (code, status) => {
    const res = apiErrorResponse(code, "some message");
    expect(res.status).toBe(status);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({ error: { code, message: "some message" } });
  });

  it("honors a statusOverride", () => {
    const res = apiErrorResponse("run_not_found", "no cookie", 401);
    expect(res.status).toBe(401);
  });
});

describe("runBudgetErrorResponse", () => {
  it("maps a RunBudgetError's code/message through apiErrorResponse", async () => {
    const err = new RunBudgetError("budget_exceeded", "This run has exhausted its budget.");
    const res = runBudgetErrorResponse(err);
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body).toEqual({ error: { code: "budget_exceeded", message: "This run has exhausted its budget." } });
  });
});

describe("missingRunCookieResponse", () => {
  it("returns a 401 with code run_not_found", async () => {
    const res = missingRunCookieResponse();
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe("run_not_found");
  });
});
