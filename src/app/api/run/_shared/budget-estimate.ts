import "server-only";
import { approxTokens } from "../../../../lib/pipeline/extract";
import { DEFAULT_RUN_BUDGET, type RunBudget } from "../../../../contracts/pipeline";

/**
 * Reservation-size design for POST /api/run/start (documented per the build brief's "your call,
 * document your choice"):
 *
 * We reserve a RunBudget scaled to the client's own size estimate (`estimatedChunks` /
 * `estimatedInputTokens` from RunStartRequestSchema), with a 25% safety margin for the gap between
 * the client's rough guess and the server's actual chunker (extract.ts's `chunkMessages`), but this
 * NEVER exceeds `DEFAULT_RUN_BUDGET` -- the hard per-run ceiling from contracts/pipeline.ts.
 * `maxUsdCents` scales proportionally with the (margin-adjusted) token estimate's share of
 * `DEFAULT_RUN_BUDGET.maxInputTokens`, floored at 1 cent so even a tiny chat gets a usable ticket.
 *
 * Net effect: a small chat reserves a small ticket (leaving more of the global daily cap available
 * for other visitors, since `checkGlobalDailyBudget` sums `consumed_usd_cents` across all runs), while
 * a chat near the size ceiling reserves close to the full default budget.
 */
const ESTIMATE_SAFETY_MARGIN = 1.25;

export function budgetFromEstimate(estimatedChunks: number, estimatedInputTokens: number): RunBudget {
  const maxChunks = Math.min(
    DEFAULT_RUN_BUDGET.maxChunks,
    Math.max(1, Math.ceil(estimatedChunks * ESTIMATE_SAFETY_MARGIN))
  );
  const maxInputTokens = Math.min(
    DEFAULT_RUN_BUDGET.maxInputTokens,
    Math.max(1, Math.ceil(estimatedInputTokens * ESTIMATE_SAFETY_MARGIN))
  );
  const tokenShare = maxInputTokens / DEFAULT_RUN_BUDGET.maxInputTokens;
  const maxUsdCents = Math.min(
    DEFAULT_RUN_BUDGET.maxUsdCents,
    Math.max(1, Math.ceil(DEFAULT_RUN_BUDGET.maxUsdCents * tokenShare))
  );
  return { maxInputTokens, maxChunks, maxUsdCents };
}

/**
 * Pre-flight per-call cost estimate, charged via `consumeRunBudget` BEFORE a /api/map,reduce,verify,
 * compose route makes its model call, so a request that would blow the run's remaining `maxUsdCents`
 * is rejected before any spend happens (per the build brief: "call consumeRunBudget(...) BEFORE doing
 * the model call").
 *
 * Mirrors run.ts's `APPROX_USD_CENTS_PER_1K_TOKENS` blended estimate -- duplicated here because
 * run.ts's constant isn't exported and run.ts is a frozen pipeline file outside this route group's
 * ownership -- but applies it to the actual request payload's text (message text for /map,
 * motif+neutralSummary text for /reduce and /compose, source-window message text for /verify) rather
 * than a flat per-call guess, so a large chunk/cluster set is charged proportionally more than a tiny
 * one. This is only ever a pre-flight *estimate* used for budget gating -- the authoritative spend
 * figure is whatever run.ts/model-client.ts's real UsageTally reports once billing is wired up.
 */
const APPROX_USD_CENTS_PER_1K_TOKENS = 0.6;
const MIN_CALL_USD_CENTS = 1;

export function estimateUsdCentsForTexts(texts: ReadonlyArray<string>): number {
  const tokens = texts.reduce((sum, t) => sum + approxTokens(t), 0);
  return Math.max(MIN_CALL_USD_CENTS, Math.ceil((tokens / 1000) * APPROX_USD_CENTS_PER_1K_TOKENS));
}
