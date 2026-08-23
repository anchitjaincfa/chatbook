/**
 * Orchestrates all 5 pipeline stages end-to-end: extract (chunk) -> ledger (per-chunk extraction)
 * -> cluster -> verify -> compose. Enforces the token/chunk/cost caps from `DEFAULT_RUN_BUDGET`
 * (contracts/pipeline.ts) BEFORE spending anything -- if the parsed chat would exceed
 * `maxInputTokens` or `maxChunks`, this throws immediately rather than partially running, and keeps
 * re-checking an estimated cost cap after each stage so a run can't blow past `maxUsdCents` either.
 *
 * Requires live model credentials to actually execute (see model-client.ts's header comment) --
 * this worktree has none, so `runPipeline` cannot be exercised end-to-end here. It is written and
 * typed to run correctly once credentials are available; `scripts/eval-pipeline.ts` drives it and
 * reports pass/fail on the architecture's safety/schema gates.
 */

import pLimit from "p-limit";
import type { Message, ParsedChat } from "../../contracts/messages";
import type { Occurrence, RunBudget, VerifiedCallback } from "../../contracts/pipeline";
import { DEFAULT_RUN_BUDGET } from "../../contracts/pipeline";
import type { BookDocument, Person } from "../../contracts/book-document";
import { chunkMessages, estimateTotalTokens, resolveChunkMessages } from "./extract";
import { extractOccurrences } from "./ledger";
import { clusterOccurrences, mergeBorderlineClusters } from "./cluster";
import { verifyCallback, type SourceWindow } from "./verify";
import { composeBook, slugifyPersonId } from "./compose";
import { emptyUsageTally, mergeUsage, type UsageTally } from "./model-client";

/** Rough blended USD-cents-per-1,000-tokens estimate used only for the budget gate, not billing. */
const APPROX_USD_CENTS_PER_1K_TOKENS = 0.6;

/** How many source messages of real conversation to include on each side of a claimed then/now message id, when building verify.ts's source windows. */
const VERIFY_WINDOW_RADIUS = 3;

/** Concurrency for per-chunk ledger extraction calls (mirrors the browser-side /api/map p-limit(3) documented in api.ts). */
const LEDGER_CONCURRENCY = 3;

export class PipelineBudgetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PipelineBudgetError";
  }
}

export interface RunPipelineResult {
  book: BookDocument;
  withheld: Occurrence[];
  usage: UsageTally;
  /**
   * Every extracted, sensitivity-tagged occurrence (not just the withheld ones) -- exposed beyond
   * the minimal {book, withheld, usage} shape so callers like scripts/eval-pipeline.ts can
   * independently re-derive the hard-exclude set (contracts/safety.ts) and audit that no
   * hard-excluded message id leaked into `book`, without trusting compose.ts's internal guard
   * alone. compose.ts already throws before returning if that guard fails; this field makes that
   * guarantee externally verifiable too.
   */
  occurrences: Occurrence[];
  meta: {
    chunkCount: number;
    occurrenceCount: number;
    clusterCount: number;
    verifiedCallbackCount: number;
    estimatedUsdCents: number;
    durationMs: number;
  };
}

function buildPeople(parsedChat: ParsedChat): Person[] {
  const seen = new Set<string>();
  const people: Person[] = [];
  for (const name of parsedChat.participants) {
    const id = slugifyPersonId(name);
    if (seen.has(id)) continue;
    seen.add(id);
    people.push({ id, displayName: name });
  }
  return people;
}

/** Union of +-VERIFY_WINDOW_RADIUS message windows around every seed message id, sorted back into chat order. */
function buildWindow(seedMessageIds: ReadonlyArray<string>, messages: ReadonlyArray<Message>): Message[] {
  const indexById = new Map(messages.map((m, i) => [m.id, i] as const));
  const included = new Map<string, Message>();
  for (const seedId of seedMessageIds) {
    const idx = indexById.get(seedId);
    if (idx === undefined) continue;
    const start = Math.max(0, idx - VERIFY_WINDOW_RADIUS);
    const end = Math.min(messages.length, idx + VERIFY_WINDOW_RADIUS + 1);
    for (let i = start; i < end; i++) included.set(messages[i].id, messages[i]);
  }
  return Array.from(included.values()).sort((a, b) => a.index - b.index);
}

function estimateUsdCents(usage: UsageTally): number {
  return Math.ceil((usage.totalTokens / 1000) * APPROX_USD_CENTS_PER_1K_TOKENS);
}

function checkBudget(usage: UsageTally, budget: RunBudget, when: string): void {
  const estimated = estimateUsdCents(usage);
  if (estimated > budget.maxUsdCents) {
    throw new PipelineBudgetError(`Estimated cost (${estimated} cents) exceeded the run budget's maxUsdCents (${budget.maxUsdCents}) ${when}.`);
  }
}

export async function runPipeline(parsedChat: ParsedChat, budget: RunBudget = DEFAULT_RUN_BUDGET): Promise<RunPipelineResult> {
  const startedAt = Date.now();
  let usage = emptyUsageTally();

  // ---- Up-front budget check, before spending anything ----
  const estimatedTokens = estimateTotalTokens(parsedChat.messages);
  if (estimatedTokens > budget.maxInputTokens) {
    throw new PipelineBudgetError(
      `Estimated input tokens (${estimatedTokens}) exceed the run budget's maxInputTokens (${budget.maxInputTokens}). Refusing to start.`
    );
  }

  const chunks = chunkMessages(parsedChat.messages);
  if (chunks.length > budget.maxChunks) {
    throw new PipelineBudgetError(
      `Chat would require ${chunks.length} chunks, exceeding the run budget's maxChunks (${budget.maxChunks}). Refusing to start.`
    );
  }

  const messagesById = new Map(parsedChat.messages.map((m) => [m.id, m] as const));

  // ---- Stage 1+2: chunk, then run the ledger extraction model call per chunk (bounded concurrency) ----
  const limit = pLimit(LEDGER_CONCURRENCY);
  const ledgerResults = await Promise.all(
    chunks.map((chunk) =>
      limit(async () => {
        const chunkMessagesResolved = resolveChunkMessages(chunk, parsedChat.messages);
        return extractOccurrences(chunk, chunkMessagesResolved);
      })
    )
  );

  const allOccurrences: Occurrence[] = [];
  for (const result of ledgerResults) {
    usage = mergeUsage(usage, result.usage);
    allOccurrences.push(...result.ledger.occurrences);
  }

  checkBudget(usage, budget, "after the ledger stage");

  // ---- Stage 3: cluster (deterministic pass, then an optional model-assisted merge) ----
  let clusters = clusterOccurrences(allOccurrences);
  if (clusters.length > 0) {
    const occurrencesById = new Map(allOccurrences.map((o) => [o.id, o] as const));
    const mergeResult = await mergeBorderlineClusters(clusters, occurrencesById);
    clusters = mergeResult.clusters;
    usage = mergeUsage(usage, mergeResult.usage);
  }

  checkBudget(usage, budget, "after the cluster stage");

  // ---- Stage 4: verify each cluster hypothesis against real source windows ----
  const occurrenceById = new Map(allOccurrences.map((o) => [o.id, o] as const));
  const verifiedCallbacks: VerifiedCallback[] = [];

  for (const cluster of clusters) {
    const thenOccurrence = occurrenceById.get(cluster.earliestOccurrenceId);
    const nowOccurrences = cluster.laterOccurrenceIds.map((id) => occurrenceById.get(id)).filter((o): o is Occurrence => Boolean(o));
    if (!thenOccurrence || nowOccurrences.length === 0) continue; // malformed cluster reference; skip defensively

    const window: SourceWindow = {
      clusterId: cluster.id,
      thenWindow: buildWindow(thenOccurrence.evidenceMessageIds, parsedChat.messages),
      nowWindow: buildWindow(nowOccurrences.flatMap((o) => o.evidenceMessageIds), parsedChat.messages),
    };

    const result = await verifyCallback(cluster, window);
    verifiedCallbacks.push(result.verifiedCallback);
    usage = mergeUsage(usage, result.usage);
    checkBudget(usage, budget, "during the verify stage");
  }

  // ---- Stage 5: compose ----
  const people = buildPeople(parsedChat);
  const composeResult = await composeBook({
    occurrences: allOccurrences,
    clusters,
    verifiedCallbacks,
    people,
    messagesById,
    sourceMeta: {
      digest: `${parsedChat.source}:${parsedChat.messageCount}:${parsedChat.dateRange[0]}`,
      messageCount: parsedChat.messageCount,
      dateRange: parsedChat.dateRange,
    },
  });
  usage = mergeUsage(usage, composeResult.usage);

  checkBudget(usage, budget, "after the compose stage");

  return {
    book: composeResult.book,
    withheld: composeResult.withheld,
    usage,
    occurrences: allOccurrences,
    meta: {
      chunkCount: chunks.length,
      occurrenceCount: allOccurrences.length,
      clusterCount: clusters.length,
      verifiedCallbackCount: verifiedCallbacks.filter((v) => v.verified).length,
      estimatedUsdCents: estimateUsdCents(usage),
      durationMs: Date.now() - startedAt,
    },
  };
}
