import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { VerifyRequestSchema, VerifyResponseSchema } from "../../../contracts/api";
import type { VerifiedCallback } from "../../../contracts/pipeline";
import { consumeRunBudget, RunBudgetError } from "../../../lib/server/run-budget";
import { logEvent, noStoreHeaders } from "../../../lib/server/safe-log";
import { verifyCallback, type SourceWindow } from "../../../lib/pipeline/verify";
import { PipelineModelError } from "../../../lib/pipeline/model-client";
import { apiErrorResponse, missingRunCookieResponse, runBudgetErrorResponse } from "../run/_shared/errors";
import { readRunCookie } from "../run/_shared/run-cookie";
import { estimateUsdCentsForTexts } from "../run/_shared/budget-estimate";

export const runtime = "nodejs";

const STAGE = "verify";

/**
 * POST /api/verify -- cluster hypotheses + source message windows in, verified/rejected callbacks
 * out. Loops `verifyCallback` (verify.ts) once per submitted cluster that has a matching
 * `sourceWindows` entry.
 *
 * KNOWN CONTRACT GAP (found in a frozen file, worked around here rather than edited -- see this
 * route group's build brief): verify.ts's `verifyCallback` wants a `SourceWindow` with SEPARATE
 * `thenWindow`/`nowWindow` message arrays (the EARLIEST-occurrence window vs. the LATER-occurrence
 * window(s)), but the frozen `VerifyRequestSchema` (contracts/api.ts) only carries a single flat
 * `messages` array per `clusterId` -- there is no way to recover which subset is "then" vs. "now"
 * from the request body alone (that split lives in Occurrence.evidenceMessageIds, and
 * VerifyRequestSchema doesn't include occurrences, only clusters). Passing the same combined window
 * as both `thenWindow` and `nowWindow` is the safest available workaround: verify.ts's own
 * `sanitizeVerifiedCallback` post-check downgrades a callback to `verified:false` only if the model
 * cites a message id outside the supplied window(s), so this can never cause a false-positive
 * "verified" callback grounded in a message actually outside the real then/now windows -- it only
 * costs the model some of the then/now framing in its prompt. Recommend the caller either send
 * separate `thenMessages`/`nowMessages` per cluster, or include occurrences in the request, so this
 * route group can split the window correctly without a workaround.
 *
 * Budget is charged (`consumeRunBudget`, `addChunks=0`) BEFORE any verify model calls, using a cost
 * estimate derived from all submitted source-window message text.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return apiErrorResponse("invalid_request", "Request body must be valid JSON.");
  }

  const parsed = VerifyRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "invalid_request" });
    return apiErrorResponse("invalid_request", "Request body failed validation against VerifyRequestSchema.");
  }

  const cookieStore = await cookies();
  const ticket = await readRunCookie(cookieStore);
  if (!ticket) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "run_not_found" });
    return missingRunCookieResponse();
  }

  const { clusters, sourceWindows } = parsed.data;
  const estimatedCents = estimateUsdCentsForTexts(sourceWindows.flatMap((w) => w.messages.map((m) => m.text)));

  try {
    await consumeRunBudget(ticket.runId, ticket.sessionHash, estimatedCents, 0);
  } catch (err) {
    if (err instanceof RunBudgetError) {
      logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: err.code });
      return runBudgetErrorResponse(err);
    }
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "internal_error" });
    return apiErrorResponse("internal_error", "Failed to reserve budget for the verify stage.");
  }

  try {
    const windowByClusterId = new Map(sourceWindows.map((w) => [w.clusterId, w] as const));
    const verifiedCallbacks: VerifiedCallback[] = [];
    let totalTokens = 0;

    for (const cluster of clusters) {
      const sw = windowByClusterId.get(cluster.id);
      if (!sw) continue; // no source window supplied for this cluster hypothesis; skip defensively

      const window: SourceWindow = { clusterId: cluster.id, thenWindow: sw.messages, nowWindow: sw.messages };
      const result = await verifyCallback(cluster, window);
      verifiedCallbacks.push(result.verifiedCallback);
      totalTokens += result.usage.totalTokens;
    }

    const response = VerifyResponseSchema.parse({ verifiedCallbacks });
    logEvent({
      stage: STAGE,
      status: "ok",
      durationMs: Date.now() - startedAt,
      tokenCount: totalTokens,
      usdCents: estimatedCents,
    });
    return NextResponse.json(response, { status: 200, headers: noStoreHeaders() });
  } catch (err) {
    const errorCode = err instanceof PipelineModelError ? "upstream_error" : "internal_error";
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode });
    return apiErrorResponse(
      errorCode,
      errorCode === "upstream_error" ? "The verify model call failed. Please retry." : "Verification failed unexpectedly."
    );
  }
}
