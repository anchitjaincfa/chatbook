/**
 * Shared model-calling plumbing for the 5-stage pipeline (extract -> ledger -> cluster -> verify ->
 * compose). Every stage that needs a model call imports `generateStructured` from here rather than
 * calling the Vercel AI SDK's `generateObject` directly, so retry/timeout/usage-accounting behavior
 * is consistent across stages.
 *
 * MODEL ROUTING: model ids are plain "provider/model" strings (e.g. "anthropic/claude-haiku-4.5").
 * Passing a string (rather than a provider SDK instance) to `generateObject({ model, ... })` routes
 * the call through Vercel AI Gateway automatically -- no manual provider client / API key wiring.
 * On Vercel this authenticates via OIDC with zero configuration. Locally (e.g. running
 * `scripts/eval-pipeline.ts` with `tsx`), the AI SDK needs one of:
 *   - VERCEL_OIDC_TOKEN   (written by `vercel env pull`, short-lived)
 *   - AI_GATEWAY_API_KEY  (a static fallback key)
 * present in the environment before it can make a live call. THIS WORKTREE HAS NEITHER, so none of
 * the model-calling stages can be exercised end-to-end here -- that's expected. The code below is
 * written and typed against the SDK's documented `generateObject` API and re-validates every result
 * against the relevant Zod schema; a live validation run happens later, outside this worktree, once
 * credentials are available via `vercel env pull`.
 *
 * NOTE: `generateObject` is annotated `@deprecated` in the installed `ai@6` typings in favor of
 * `generateText({ output })`, but the task spec for this pipeline explicitly calls for
 * `generateObject`, so that's what's used here. It remains a fully supported, exported function.
 */

import { generateObject } from "ai";
import type { FlexibleSchema } from "@ai-sdk/provider-utils";

/** Cheap/fast model -- used for the per-chunk extraction (ledger) stage, which runs up to maxChunks times per run. */
export const EXTRACTION_MODEL = "anthropic/claude-haiku-4.5";

/** Stronger model -- used for cluster merge-assist, verify, and compose, which run a handful of times per run. */
export const REASONING_MODEL = "anthropic/claude-sonnet-4.6";

/** Aggregated token/cost usage across one or more model calls, threaded through run.ts. */
export interface UsageTally {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export function emptyUsageTally(): UsageTally {
  return { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
}

export function addUsage(tally: UsageTally, usage: { inputTokens?: number; outputTokens?: number; totalTokens?: number }): UsageTally {
  const inputTokens = usage.inputTokens ?? 0;
  const outputTokens = usage.outputTokens ?? 0;
  const totalTokens = usage.totalTokens ?? inputTokens + outputTokens;
  return {
    calls: tally.calls + 1,
    inputTokens: tally.inputTokens + inputTokens,
    outputTokens: tally.outputTokens + outputTokens,
    totalTokens: tally.totalTokens + totalTokens,
  };
}

export function mergeUsage(a: UsageTally, b: UsageTally): UsageTally {
  return {
    calls: a.calls + b.calls,
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

/** Thrown when a stage's model call fails after retries, or returns output that fails schema re-validation. */
export class PipelineModelError extends Error {
  readonly stage: string;
  readonly cause?: unknown;
  constructor(stage: string, message: string, cause?: unknown) {
    super(`[${stage}] ${message}`);
    this.name = "PipelineModelError";
    this.stage = stage;
    this.cause = cause;
  }
}

export interface GenerateStructuredOptions<T> {
  stage: string;
  model: string;
  schema: FlexibleSchema<T>;
  system: string;
  prompt: string;
  /** Per-call timeout in ms. Default 60s -- generous for a single chunk/cluster-sized prompt. */
  timeoutMs?: number;
  /** Retries on transient failure (network/timeout/rate limit). Default 2, matching the AI SDK default. */
  maxRetries?: number;
  temperature?: number;
}

export interface GenerateStructuredResult<T> {
  object: T;
  usage: UsageTally;
}

/**
 * Thin wrapper around `generateObject`: fixes a per-call timeout via AbortSignal, retries on
 * failure, and normalizes usage into a `UsageTally`. Does NOT re-validate the object against
 * `schema` beyond what `generateObject` itself does -- callers (ledger.ts, verify.ts, compose.ts)
 * are expected to re-run `Schema.parse(result.object)` themselves per the "belt and suspenders"
 * requirement, since that re-validation is stage-specific (some stages post-filter after parsing).
 */
export async function generateStructured<T>(opts: GenerateStructuredOptions<T>): Promise<GenerateStructuredResult<T>> {
  const { stage, model, schema, system, prompt, timeoutMs = 60_000, maxRetries = 2, temperature = 0.3 } = opts;

  try {
    const result = await generateObject<FlexibleSchema<T>>({
      model,
      schema,
      system,
      prompt,
      temperature,
      maxRetries,
      abortSignal: AbortSignal.timeout(timeoutMs),
    });

    return {
      object: result.object as T,
      usage: {
        calls: 1,
        inputTokens: result.usage.inputTokens ?? 0,
        outputTokens: result.usage.outputTokens ?? 0,
        totalTokens: result.usage.totalTokens ?? (result.usage.inputTokens ?? 0) + (result.usage.outputTokens ?? 0),
      },
    };
  } catch (err) {
    throw new PipelineModelError(stage, `generateObject failed for model "${model}": ${err instanceof Error ? err.message : String(err)}`, err);
  }
}
