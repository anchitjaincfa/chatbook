// Relative imports -- see api-client.ts's comment on why (no vitest.config.ts in this repo means
// the "@/*" alias only resolves under Next/tsc, not under `vitest run`).
import type { ParsedChat } from "../../contracts/messages";
import { DEFAULT_RUN_BUDGET, type RunBudget } from "../../contracts/pipeline";
// Reused, not reimplemented: `extract.ts` is a pure, dependency-free module (no `server-only`
// import, no Node built-ins), so it's safe to import directly from client code here.
import { chunkMessages, estimateTotalTokens } from "../../lib/pipeline/extract";

export interface RunEstimate {
  estimatedChunks: number;
  estimatedInputTokens: number;
}

/**
 * Cheap, client-side estimate of what a full pipeline run would cost, using the same chunking
 * function the server-side map stage will use. This never calls the network -- it's the up-front
 * gate that decides whether we even attempt `/api/run/start`.
 */
export function estimateRun(chat: ParsedChat): RunEstimate {
  return {
    estimatedChunks: chunkMessages(chat.messages).length,
    estimatedInputTokens: estimateTotalTokens(chat.messages),
  };
}

export function isWithinBudget(
  estimate: RunEstimate,
  budget: RunBudget = DEFAULT_RUN_BUDGET
): boolean {
  return (
    estimate.estimatedInputTokens <= budget.maxInputTokens &&
    estimate.estimatedChunks <= budget.maxChunks
  );
}
