import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ReduceRequestSchema, ReduceResponseSchema } from "../../../contracts/api";
import type { Cluster, Occurrence } from "../../../contracts/pipeline";
import { consumeRunBudget, RunBudgetError } from "../../../lib/server/run-budget";
import { logEvent, noStoreHeaders } from "../../../lib/server/safe-log";
import { clusterOccurrences, mergeBorderlineClusters } from "../../../lib/pipeline/cluster";
import { PipelineModelError } from "../../../lib/pipeline/model-client";
import { apiErrorResponse, missingRunCookieResponse, runBudgetErrorResponse } from "../run/_shared/errors";
import { readRunCookie } from "../run/_shared/run-cookie";
import { estimateUsdCentsForTexts } from "../run/_shared/budget-estimate";

export const runtime = "nodejs";

const STAGE = "reduce";

/**
 * POST /api/reduce -- the full compact occurrence ledger in, cluster hypotheses out. One call per
 * run. Mirrors run.ts's stage-3 orchestration: a free, deterministic `clusterOccurrences` fuzzy-match
 * pass, followed by an optional model-assisted `mergeBorderlineClusters` pass when there's more than
 * one cluster hypothesis to potentially merge.
 *
 * Budget is charged (`consumeRunBudget`, `addChunks=0` -- only /api/map's per-chunk calls count
 * against `maxChunks`) BEFORE the merge-assist model call, using a cost estimate derived from the
 * submitted occurrences' motif/summary text.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return apiErrorResponse("invalid_request", "Request body must be valid JSON.");
  }

  const parsed = ReduceRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "invalid_request" });
    return apiErrorResponse("invalid_request", "Request body failed validation against ReduceRequestSchema.");
  }

  const cookieStore = await cookies();
  const ticket = await readRunCookie(cookieStore);
  if (!ticket) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "run_not_found" });
    return missingRunCookieResponse();
  }

  const { occurrences } = parsed.data as { occurrences: Occurrence[] };
  const estimatedCents = estimateUsdCentsForTexts(occurrences.flatMap((o) => [o.motif, o.neutralSummary]));

  try {
    await consumeRunBudget(ticket.runId, ticket.sessionHash, estimatedCents, 0);
  } catch (err) {
    if (err instanceof RunBudgetError) {
      logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: err.code });
      return runBudgetErrorResponse(err);
    }
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "internal_error" });
    return apiErrorResponse("internal_error", "Failed to reserve budget for the reduce stage.");
  }

  try {
    let clusters: Cluster[] = clusterOccurrences(occurrences);
    let totalTokens = 0;
    if (clusters.length > 0) {
      const occurrencesById = new Map(occurrences.map((o) => [o.id, o] as const));
      const mergeResult = await mergeBorderlineClusters(clusters, occurrencesById);
      clusters = mergeResult.clusters;
      totalTokens = mergeResult.usage.totalTokens;
    }

    const response = ReduceResponseSchema.parse({ clusters });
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
      errorCode === "upstream_error"
        ? "The cluster-merge model call failed. Please retry."
        : "Clustering failed unexpectedly."
    );
  }
}
