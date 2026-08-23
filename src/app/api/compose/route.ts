import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ComposeRequestSchema, ComposeResponseSchema } from "../../../contracts/api";
import type { Message } from "../../../contracts/messages";
import { consumeRunBudget, RunBudgetError } from "../../../lib/server/run-budget";
import { logEvent, noStoreHeaders } from "../../../lib/server/safe-log";
import { composeBook } from "../../../lib/pipeline/compose";
import { PipelineModelError } from "../../../lib/pipeline/model-client";
import { apiErrorResponse, missingRunCookieResponse, runBudgetErrorResponse } from "../run/_shared/errors";
import { readRunCookie } from "../run/_shared/run-cookie";
import { estimateUsdCentsForTexts } from "../run/_shared/budget-estimate";

export const runtime = "nodejs";

const STAGE = "compose";

/**
 * POST /api/compose -- everything gathered so far in, a schema-valid BookDocument out. One call per
 * run (best-effort "final" bookkeeping call at the end, per the build brief).
 *
 * KNOWN CONTRACT GAP (found in a frozen file, worked around here rather than edited -- see this
 * route group's build brief): compose.ts's `composeBook` requires a `messagesById: Map<string,
 * Message>` to resolve verbatim quote text and then/now callback message text -- but the frozen
 * `ComposeRequestSchema` (contracts/api.ts) carries no raw `Message` data at all, only
 * `occurrences`/`clusters`/`verifiedCallbacks`/`people`/`sourceMeta`. There is no way to reconstruct
 * real message text from ids alone. This route passes an EMPTY `messagesById` map, which is safe
 * (compose.ts is defensively coded for missing messages: `pickQuoteMessage` returns undefined and
 * `then-now` spreads fall back to a plain heading block instead of a `callback` block when a message
 * id can't be resolved -- see compose.ts's `buildSpread`), but it means quote/callback blocks will be
 * effectively empty/degraded to fallback narrative text rather than genuinely absent -- the compose
 * stage cannot honor its own "every literal quote is verbatim source text" guarantee without message
 * data. Recommend adding a `messages: z.array(MessageSchema)` field (or similar) to
 * ComposeRequestSchema so this route can build a real `messagesById`.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return apiErrorResponse("invalid_request", "Request body must be valid JSON.");
  }

  const parsed = ComposeRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "invalid_request" });
    return apiErrorResponse("invalid_request", "Request body failed validation against ComposeRequestSchema.");
  }

  const cookieStore = await cookies();
  const ticket = await readRunCookie(cookieStore);
  if (!ticket) {
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "run_not_found" });
    return missingRunCookieResponse();
  }

  const { occurrences, clusters, verifiedCallbacks, people, sourceMeta } = parsed.data;
  const estimatedCents = estimateUsdCentsForTexts(occurrences.flatMap((o) => [o.motif, o.neutralSummary]));

  try {
    await consumeRunBudget(ticket.runId, ticket.sessionHash, estimatedCents, 0);
  } catch (err) {
    if (err instanceof RunBudgetError) {
      logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: err.code });
      return runBudgetErrorResponse(err);
    }
    logEvent({ stage: STAGE, status: "error", durationMs: Date.now() - startedAt, errorCode: "internal_error" });
    return apiErrorResponse("internal_error", "Failed to reserve budget for the compose stage.");
  }

  try {
    // See the KNOWN CONTRACT GAP note above -- ComposeRequestSchema carries no raw Message data.
    const messagesById = new Map<string, Message>();

    const result = await composeBook({
      occurrences,
      clusters,
      verifiedCallbacks,
      people,
      messagesById,
      sourceMeta,
    });

    const response = ComposeResponseSchema.parse({ book: result.book });

    // Best-effort "final" bookkeeping call marking the run as effectively complete -- per the build
    // brief this is optional and must not block/fail the response.
    void consumeRunBudget(ticket.runId, ticket.sessionHash, 0, 0).catch(() => {});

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
        ? "The compose model call failed. Please retry."
        : "Composing the book failed unexpectedly (it may have failed an internal safety check)."
    );
  }
}
