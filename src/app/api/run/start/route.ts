import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { RunStartRequestSchema, RunStartResponseSchema } from "../../../../contracts/api";
import { getOrCreateSessionId, setSessionCookie } from "../../../../lib/server/session";
import { hashSessionId } from "../../../../lib/server/session-hash";
import { reserveRun, RunBudgetError } from "../../../../lib/server/run-budget";
import { checkGlobalDailyBudget } from "../../../../lib/server/circuit-breaker";
import { logEvent, noStoreHeaders } from "../../../../lib/server/safe-log";
import { apiErrorResponse, runBudgetErrorResponse } from "../_shared/errors";
import { setRunCookie, ttlSecondsFromExpiresAt } from "../_shared/run-cookie";
import { budgetFromEstimate } from "../_shared/budget-estimate";

export const runtime = "nodejs";

const STAGE = "run-start";

/**
 * POST /api/run/start -- reserves a per-run budget ticket BEFORE any model call, per the locked
 * architecture (contracts/api.ts's RunTicketSchema header comment). On success this sets two
 * cookies: the existing `cb_session` visitor cookie (session.ts) and a new short-lived signed
 * `cb_run` cookie (../_shared/run-cookie.ts) carrying `{runId, sessionHash}` -- every subsequent
 * /api/map,reduce,verify,compose call reads the run identity from that cookie server-side rather
 * than trusting a client-supplied runId, since RunTicketSchema and MapRequestSchema/etc. deliberately
 * carry no runId field in the request body (see this route group's build brief).
 */
export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return apiErrorResponse("invalid_request", "Request body must be valid JSON.");
  }

  const parsed = RunStartRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "invalid_request" });
    return apiErrorResponse("invalid_request", "Request body failed validation against RunStartRequestSchema.");
  }

  // ---- Global daily circuit breaker, checked before touching any per-session budget ----
  let globalStatus;
  try {
    globalStatus = await checkGlobalDailyBudget();
  } catch {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "internal_error" });
    return apiErrorResponse("internal_error", "Could not check the global daily budget. Please try again shortly.");
  }
  if (!globalStatus.ok) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "rate_limited" });
    return apiErrorResponse(
      "rate_limited",
      "The global daily demo budget has been reached for today. Please come back tomorrow, or try the sample book instead."
    );
  }

  const cookieStore = await cookies();
  const { sessionId } = await getOrCreateSessionId(cookieStore);
  const sessionHash = hashSessionId(sessionId);
  const budget = budgetFromEstimate(parsed.data.estimatedChunks, parsed.data.estimatedInputTokens);

  let ticket;
  try {
    ticket = await reserveRun(sessionHash, budget);
  } catch (err) {
    if (err instanceof RunBudgetError) {
      logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: err.code });
      return runBudgetErrorResponse(err);
    }
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "internal_error" });
    return apiErrorResponse("internal_error", "Failed to reserve a run budget.");
  }

  await setSessionCookie(cookieStore, sessionId);
  const ttlSeconds = ttlSecondsFromExpiresAt(ticket.expiresAt);
  await setRunCookie(cookieStore, { runId: ticket.runId, sessionHash }, ttlSeconds);

  const response = RunStartResponseSchema.parse({ runId: ticket.runId, expiresAt: ticket.expiresAt });
  logEvent({ stage: STAGE, status: "ok", durationMs: Date.now() - startedAt });
  return NextResponse.json(response, { status: 200, headers: noStoreHeaders() });
}
