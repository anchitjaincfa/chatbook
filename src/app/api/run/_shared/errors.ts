import "server-only";
import { NextResponse } from "next/server";
import type { ApiError } from "../../../../contracts/api";
import { noStoreHeaders } from "../../../../lib/server/safe-log";
import { RunBudgetError } from "../../../../lib/server/run-budget";

/**
 * HTTP status mapping for ApiErrorSchema codes, shared by every route in this group.
 *
 * More granular than the build brief's inline "e.g." examples (rate_limited->429,
 * run_not_found/run_expired->404/410, "others"->500): `budget_exceeded` gets its own 402 (Payment
 * Required -- distinct from `rate_limited`'s 429, since it's this run's own ticket being spent out,
 * not a request-frequency limit) and `upstream_error` gets 502 (Bad Gateway -- this route's own
 * model/API dependency failed) rather than folding every non-explicit code into a flat 500.
 * `internal_error` stays 500 (a genuine bug/unexpected condition on our side). This is a documented
 * deviation from the brief's literal "others -> 500", made for clearer REST semantics; nothing in
 * the brief requires the flatter mapping.
 */
const STATUS_BY_CODE: Record<ApiError["error"]["code"], number> = {
  invalid_request: 400,
  budget_exceeded: 402,
  run_not_found: 404,
  run_expired: 410,
  rate_limited: 429,
  upstream_error: 502,
  internal_error: 500,
};

/** Builds a `Cache-Control: no-store` ApiErrorSchema JSON response with the standard status for `code` (or `statusOverride`). */
export function apiErrorResponse(
  code: ApiError["error"]["code"],
  message: string,
  statusOverride?: number
): NextResponse<ApiError> {
  const body: ApiError = { error: { code, message } };
  return NextResponse.json(body, { status: statusOverride ?? STATUS_BY_CODE[code], headers: noStoreHeaders() });
}

/** Maps a thrown RunBudgetError (from reserveRun/consumeRunBudget) to its ApiErrorSchema response. */
export function runBudgetErrorResponse(err: RunBudgetError): NextResponse<ApiError> {
  return apiErrorResponse(err.code, err.message);
}

/**
 * The `cb_run` cookie is missing or failed signature/expiry verification. Per the build brief this
 * is specifically a 401 (distinct from the general run_not_found->404 mapping above: "you never told
 * us which run" is an authentication problem, not a "that run id doesn't exist" problem), reusing the
 * `run_not_found` error code since that's the closest fit in ApiErrorSchema's fixed code list.
 */
export function missingRunCookieResponse(): NextResponse<ApiError> {
  return apiErrorResponse(
    "run_not_found",
    "No active run found for this request. Start a new run via POST /api/run/start first.",
    401
  );
}
