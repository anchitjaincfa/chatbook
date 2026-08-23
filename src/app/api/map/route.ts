import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { MapRequestSchema, MapResponseSchema } from "../../../contracts/api";
import { consumeRunBudget, RunBudgetError } from "../../../lib/server/run-budget";
import { logEvent, noStoreHeaders } from "../../../lib/server/safe-log";
import { extractOccurrences } from "../../../lib/pipeline/ledger";
import { PipelineModelError } from "../../../lib/pipeline/model-client";
import { apiErrorResponse, missingRunCookieResponse, runBudgetErrorResponse } from "../run/_shared/errors";
import { readRunCookie } from "../run/_shared/run-cookie";
import { estimateUsdCentsForTexts } from "../run/_shared/budget-estimate";

export const runtime = "nodejs";

const STAGE = "map";

/**
 * POST /api/map -- one chunk of messages in, one chunk's occurrence candidates out. Called up to
 * `maxChunks` times per run (browser p-limit(3) concurrency, per api.ts's header comment).
 *
 * Budget is charged (`consumeRunBudget`, `addChunks=1`) BEFORE the model call, using a per-chunk
 * cost estimate derived from the chunk's own message text (see ../run/_shared/budget-estimate.ts) --
 * if that pre-flight charge throws `budget_exceeded`, the model is never called.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return apiErrorResponse("invalid_request", "Request body must be valid JSON.");
  }

  const parsed = MapRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "invalid_request" });
    return apiErrorResponse("invalid_request", "Request body failed validation against MapRequestSchema.");
  }

  const cookieStore = await cookies();
  const ticket = await readRunCookie(cookieStore);
  if (!ticket) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "run_not_found" });
    return missingRunCookieResponse();
  }

  const { chunk, messages } = parsed.data;
  const estimatedCents = estimateUsdCentsForTexts(messages.map((m) => m.text));

  try {
    await consumeRunBudget(ticket.runId, ticket.sessionHash, estimatedCents, 1);
  } catch (err) {
    if (err instanceof RunBudgetError) {
      logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: err.code });
      return runBudgetErrorResponse(err);
    }
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "internal_error" });
    return apiErrorResponse("internal_error", "Failed to reserve budget for this chunk.");
  }

  try {
    const result = await extractOccurrences(chunk, messages);
    const response = MapResponseSchema.parse({ chunkIndex: chunk.chunkIndex, occurrences: result.ledger.occurrences });
    logEvent({
      stage: STAGE,
      status: "ok",
      durationMs: Date.now() - startedAt,
      tokenCount: result.usage.totalTokens,
      usdCents: estimatedCents,
    });
    return NextResponse.json(response, { status: 200, headers: noStoreHeaders() });
  } catch (err) {
    const errorCode = err instanceof PipelineModelError ? "upstream_error" : "internal_error";
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode });
    return apiErrorResponse(
      errorCode,
      errorCode === "upstream_error"
        ? "The extraction model call failed for this chunk. Please retry."
        : "Extraction failed unexpectedly for this chunk."
    );
  }
}
