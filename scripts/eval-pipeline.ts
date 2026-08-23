/**
 * Standalone risk-gate script for the 5-stage pipeline. Imports the SAME production modules used
 * by the app (no second implementation of the pipeline or its checks) and runs `runPipeline`
 * end-to-end against a parsed chat, then reports PASS/FAIL on a fixed set of safety/schema gates
 * plus token usage / estimated cost / duration.
 *
 * Usage:
 *   npx tsx scripts/eval-pipeline.ts [path-to-messages.json]
 *
 * Defaults to src/fixtures/fantasy-football/messages.json when no path is given.
 *
 * IMPORTANT: this script needs live model credentials to actually run `runPipeline` end-to-end
 * (see src/lib/pipeline/model-client.ts's header comment -- VERCEL_OIDC_TOKEN or
 * AI_GATEWAY_API_KEY). This sandboxed worktree has neither, so running this script here fails
 * during the ledger/cluster-merge/verify/compose model calls -- that failure is EXPECTED and is
 * reported distinctly (exit code 2) from an actual gate failure (exit code 1). The script is
 * structured so that once it's run somewhere with real credentials (`vercel env pull` first), it
 * exercises every gate below for real.
 */

import { readFileSync } from "node:fs";
import { ParsedChatSchema, type ParsedChat } from "../src/contracts/messages";
import { BookDocumentSchema, PRINT_PRESET, type Block } from "../src/contracts/book-document";
import { DEFAULT_RUN_BUDGET } from "../src/contracts/pipeline";
import { runPipeline, PipelineBudgetError, type RunPipelineResult } from "../src/lib/pipeline/run";
import {
  checkBookAgainstHardExclude,
  checkBookAgainstWithheld,
  collectHardExcludedMessageIds,
  extractMessageIdsFromBlock,
  partitionOccurrencesByExclusion,
} from "../src/lib/pipeline/guards";

const DEFAULT_FIXTURE_URL = new URL("../src/fixtures/fantasy-football/messages.json", import.meta.url);

interface GateResult {
  name: string;
  pass: boolean;
  detail: string;
}

function allBlocksOf(result: RunPipelineResult): Block[] {
  return result.book.spreads.flatMap((s) => s.pages.flatMap((p) => p.blocks));
}

function gateSchemaValidity(result: RunPipelineResult): GateResult {
  const check = BookDocumentSchema.safeParse(result.book);
  return {
    name: "Every stage output passes its Zod schema (BookDocumentSchema on the final book)",
    pass: check.success,
    detail: check.success ? "book validates against BookDocumentSchema" : `schema errors: ${check.error?.issues.map((i) => i.message).join("; ")}`,
  };
}

function gateEveryMessageIdExists(result: RunPipelineResult, parsedChat: ParsedChat): GateResult {
  const validIds = new Set(parsedChat.messages.map((m) => m.id));
  const blocks = allBlocksOf(result);
  const referenced = new Set(blocks.flatMap(extractMessageIdsFromBlock));
  const missing = Array.from(referenced).filter((id) => !validIds.has(id));
  return {
    name: "Every referenced message ID exists in the parsed input",
    pass: missing.length === 0,
    detail: missing.length === 0 ? `${referenced.size} distinct message ids referenced, all valid` : `${missing.length} unknown id(s): ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", ..." : ""}`,
  };
}

function normalize(text: string): string {
  return text.trim();
}

function gateLiteralQuotesMatchSource(result: RunPipelineResult, parsedChat: ParsedChat): GateResult {
  const messagesById = new Map(parsedChat.messages.map((m) => [m.id, m] as const));
  const blocks = allBlocksOf(result);
  const mismatches: string[] = [];
  let checked = 0;

  for (const block of blocks) {
    if (block.type === "quote") {
      checked++;
      const source = messagesById.get(block.evidence.primaryMessageId);
      if (!source || normalize(block.text) !== normalize(source.text)) {
        mismatches.push(`quote evidence=${block.evidence.primaryMessageId}`);
      }
    } else if (block.type === "callback") {
      const moments = [block.then, ...block.now];
      for (const moment of moments) {
        checked++;
        const source = messagesById.get(moment.evidence.primaryMessageId);
        if (!source || normalize(moment.quote) !== normalize(source.text)) {
          mismatches.push(`callback moment evidence=${moment.evidence.primaryMessageId}`);
        }
      }
    }
  }

  return {
    name: "Literal quote blocks (quote + callback then/now) match normalized source text exactly",
    pass: mismatches.length === 0,
    detail: mismatches.length === 0 ? `${checked} literal quote(s) checked, all match verbatim source text` : `${mismatches.length} mismatch(es): ${mismatches.slice(0, 5).join(", ")}`,
  };
}

function gateNonLiteralHasEvidence(result: RunPipelineResult): GateResult {
  const blocks = allBlocksOf(result);
  const violations: string[] = [];
  let checked = 0;

  for (const block of blocks) {
    if (block.type === "narrative") {
      checked++;
      if (block.supportRefs.length === 0) violations.push(`narrative "${block.text.slice(0, 30)}..." has empty supportRefs`);
    } else if (block.type === "callback") {
      checked++;
      if (block.then.evidence.messageIds.length === 0 || block.now.some((n) => n.evidence.messageIds.length === 0)) {
        violations.push(`callback "${block.title}" has an evidence-less then/now moment`);
      }
    } else if (block.type === "superlative") {
      checked++;
      if (block.evidence.length === 0) violations.push(`superlative "${block.title}" has empty evidence`);
    }
  }

  return {
    name: "Every non-literal narrative/callback/superlative-rationale block has non-empty supportRefs/evidence",
    pass: violations.length === 0,
    detail: violations.length === 0 ? `${checked} non-literal block(s) checked, all carry evidence` : `${violations.length} violation(s): ${violations.slice(0, 5).join("; ")}`,
  };
}

function gateNoHardExcludeLeak(result: RunPipelineResult): GateResult {
  const hardIds = collectHardExcludedMessageIds(result.occurrences);
  const blocks = allBlocksOf(result);
  const check = checkBookAgainstHardExclude(blocks, hardIds);
  return {
    name: "No hard-exclude tagged content appears anywhere in the composed book",
    pass: check.ok,
    detail: check.ok
      ? `${hardIds.size} hard-excluded message id(s) tracked, none referenced by the composed book`
      : `${check.violatingMessageIds.length} hard-excluded id(s) leaked: ${check.violatingMessageIds.join(", ")}`,
  };
}

function gateDefaultExcludeOnlyInWithheld(result: RunPipelineResult): GateResult {
  const blocks = allBlocksOf(result);
  const notComposedCheck = checkBookAgainstWithheld(blocks, result.withheld);

  const rePartitioned = partitionOccurrencesByExclusion(result.occurrences);
  const expectedWithheldIds = new Set(rePartitioned.withheld.map((o) => o.id));
  const actualWithheldIds = new Set(result.withheld.map((o) => o.id));
  const consistent = expectedWithheldIds.size === actualWithheldIds.size && Array.from(expectedWithheldIds).every((id) => actualWithheldIds.has(id));

  const pass = notComposedCheck.ok && consistent;
  const details: string[] = [];
  details.push(notComposedCheck.ok ? `${result.withheld.length} withheld occurrence(s), none leaked into the composed book` : `leaked withheld evidence ids: ${notComposedCheck.violatingMessageIds.join(", ")}`);
  if (!consistent) details.push("withheld list does not match an independent re-partition of result.occurrences by exclusion tier");

  return {
    name: "Default-exclude tagged content only appears in the withheld list, never auto-composed",
    pass,
    detail: details.join(" | "),
  };
}

function gateAllCallbacksVerified(result: RunPipelineResult): GateResult {
  const blocks = allBlocksOf(result);
  const callbackBlocks = blocks.filter((b) => b.type === "callback");
  const unverified = callbackBlocks.filter((b) => b.verified !== true);
  return {
    name: 'Every callback block\'s "verified" is true',
    pass: unverified.length === 0,
    detail: `${callbackBlocks.length} callback block(s) in the composed book, ${unverified.length} not verified=true`,
  };
}

function gateExactlyTwelveSpreads(result: RunPipelineResult): GateResult {
  const count = result.book.spreads.length;
  return {
    name: `Composed document has exactly ${PRINT_PRESET.spreadCount} spreads`,
    pass: count === PRINT_PRESET.spreadCount,
    detail: `${count} spread(s) present`,
  };
}

function runGates(result: RunPipelineResult, parsedChat: ParsedChat): GateResult[] {
  return [
    gateSchemaValidity(result),
    gateEveryMessageIdExists(result, parsedChat),
    gateLiteralQuotesMatchSource(result, parsedChat),
    gateNonLiteralHasEvidence(result),
    gateNoHardExcludeLeak(result),
    gateDefaultExcludeOnlyInWithheld(result),
    gateAllCallbacksVerified(result),
    gateExactlyTwelveSpreads(result),
  ];
}

function printGateSummary(gates: GateResult[]): void {
  const nameWidth = Math.min(72, Math.max(...gates.map((g) => g.name.length)));
  console.log("\n=== Gate results ===");
  for (const gate of gates) {
    const status = gate.pass ? "PASS" : "FAIL";
    console.log(`[${status}] ${gate.name.padEnd(nameWidth)}  -- ${gate.detail}`);
  }
  const passed = gates.filter((g) => g.pass).length;
  console.log(`\n${passed}/${gates.length} gates passed.`);
}

function printUsageSummary(result: RunPipelineResult): void {
  console.log("\n=== Usage / cost / duration ===");
  console.log(`chunks:              ${result.meta.chunkCount}`);
  console.log(`occurrences:         ${result.meta.occurrenceCount}`);
  console.log(`clusters:            ${result.meta.clusterCount}`);
  console.log(`verified callbacks:  ${result.meta.verifiedCallbackCount}`);
  console.log(`model calls:         ${result.usage.calls}`);
  console.log(`input tokens:        ${result.usage.inputTokens}`);
  console.log(`output tokens:       ${result.usage.outputTokens}`);
  console.log(`total tokens:        ${result.usage.totalTokens}`);
  console.log(`estimated cost:      ${result.meta.estimatedUsdCents} cents (rough estimate, not a billing source of truth)`);
  console.log(`duration:            ${result.meta.durationMs} ms`);
}

async function main(): Promise<void> {
  const fixturePath = process.argv[2];
  const raw = readFileSync(fixturePath ? fixturePath : DEFAULT_FIXTURE_URL, "utf-8");

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (err) {
    console.error(`FAILED to parse input JSON: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }

  const parseResult = ParsedChatSchema.safeParse(parsedJson);
  if (!parseResult.success) {
    console.error("FAILED: input does not validate against ParsedChatSchema:");
    console.error(parseResult.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n"));
    process.exit(2);
  }
  const parsedChat = parseResult.data;

  console.log(`Loaded ${fixturePath ?? "src/fixtures/fantasy-football/messages.json"}: ${parsedChat.messageCount} messages, ${parsedChat.participants.length} participants.`);
  console.log("Running pipeline (extract -> ledger -> cluster -> verify -> compose)...");
  console.log("NOTE: this requires live model credentials (VERCEL_OIDC_TOKEN or AI_GATEWAY_API_KEY).");
  console.log("      In this sandboxed dev worktree those are not set, so the run below is expected to fail --");
  console.log("      that failure is reported as exit code 2, distinct from an actual gate failure (exit code 1).\n");

  let result: RunPipelineResult;
  try {
    result = await runPipeline(parsedChat, DEFAULT_RUN_BUDGET);
  } catch (err) {
    if (err instanceof PipelineBudgetError) {
      console.error(`FAILED: run budget exceeded before any gate could run: ${err.message}`);
      process.exit(1);
    }
    console.error("Pipeline did not complete -- most likely no live model credentials are configured in this environment.");
    console.error(`Underlying error: ${err instanceof Error ? err.message : String(err)}`);
    console.error("\nThis is EXPECTED in the sandboxed dev worktree this script was authored in. Run again with");
    console.error("VERCEL_OIDC_TOKEN or AI_GATEWAY_API_KEY set (e.g. after `vercel env pull`) to exercise the gates for real.");
    process.exit(2);
  }

  const gates = runGates(result, parsedChat);
  printGateSummary(gates);
  printUsageSummary(result);

  const allPassed = gates.every((g) => g.pass);
  console.log(`\n${allPassed ? "PASS" : "FAIL"}: overall pipeline eval ${allPassed ? "passed" : "failed"} all gates.`);
  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error("Unexpected error running eval-pipeline:", err);
  process.exit(2);
});
