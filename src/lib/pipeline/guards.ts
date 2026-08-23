/**
 * Shared, pure, unit-testable validation helpers used by compose.ts before a BookDocument is
 * returned. Nothing here calls a model -- these are heuristic/deterministic safety nets that run
 * AFTER text has been drafted (by a human-equivalent process or a model), to catch the failure
 * modes the architecture cares about most: unsupported claims, gamed superlatives, and sensitive
 * content leaking past the exclusion tiers.
 */

import type { Block, EvidenceRef, TextSupportKind } from "../../contracts/book-document";
import type { Occurrence } from "../../contracts/pipeline";
import { type SensitivityTag, worstExclusionTier } from "../../contracts/safety";

// ---- 1. Unsupported chronology/causation/frequency/comparative claims ----

/**
 * Heuristic phrase patterns that indicate a sentence is asserting something beyond what a single
 * summarized/paraphrased fact should claim -- absolute frequency ("always"/"never"), a chronology
 * claim ("started this"), unearned causation ("because"), or an unearned comparative/superlative
 * ("the best", "the worst") stated outside of an actual `superlative` block.
 *
 * THIS IS A HEURISTIC, NOT A PERFECT CHECK. It will have false positives (e.g. a literal quote's
 * *content* legitimately containing the word "always") and false negatives (a claim phrased without
 * any of these trigger words). It exists as a cheap last-line safety net on top of the structural
 * requirement (every non-literal block already must carry real supportRefs/evidence) -- not as a
 * substitute for good prompting.
 */
export const UNSUPPORTED_CLAIM_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "absolute-frequency", pattern: /\b(always|never|invariably|without fail|every single (time|year|week))\b/i },
  { label: "chronology-claim", pattern: /\b(started (it|this|the)|first (time|ever)|originated|kicked off|the origin of)\b/i },
  { label: "causation-claim", pattern: /\bbecause\b/i },
  { label: "comparative-claim", pattern: /\b(the )?(most|best|worst|biggest|greatest|least)\b/i },
];

export interface ClaimCheckResult {
  flagged: boolean;
  violations: string[]; // labels of matched patterns
}

/**
 * Flags a generated sentence if its `supportKind` is anything other than "literal_quote" AND it
 * matches one of the unsupported-claim heuristics. Literal quotes are exempt because they are
 * exact source text (the claim, if any, belongs to the original speaker, not to us).
 */
export function flagUnsupportedClaim(text: string, supportKind: TextSupportKind): ClaimCheckResult {
  if (supportKind === "literal_quote") {
    return { flagged: false, violations: [] };
  }
  const violations = UNSUPPORTED_CLAIM_PATTERNS.filter((p) => p.pattern.test(text)).map((p) => p.label);
  return { flagged: violations.length > 0, violations };
}

// ---- 2. Superlative evidence must not be gamed with duplicate evidence ----

export interface SuperlativeEvidenceCheckResult {
  ok: boolean;
  reason?: string;
  distinctMessageCount: number;
}

/**
 * `SuperlativeBlockSchema` already structurally enforces `evidence.length >= 2`. This adds the
 * semantic check the schema can't express: those >=2 evidence entries must point at genuinely
 * distinct evidence (distinct primaryMessageId), not the same message cited twice to satisfy the
 * count.
 */
export function guardSuperlativeEvidence(evidence: ReadonlyArray<EvidenceRef>): SuperlativeEvidenceCheckResult {
  const distinctPrimary = new Set(evidence.map((e) => e.primaryMessageId));
  if (distinctPrimary.size < 2) {
    return {
      ok: false,
      reason: `Superlative evidence must cite >=2 distinct primary messages; found ${distinctPrimary.size} distinct out of ${evidence.length} entries.`,
      distinctMessageCount: distinctPrimary.size,
    };
  }
  return { ok: true, distinctMessageCount: distinctPrimary.size };
}

// ---- 3. Extracting every message id a block references (used by both exclusion checks below) ----

/** Every message id referenced anywhere within one composed `Block`, regardless of block type. */
export function extractMessageIdsFromBlock(block: Block): string[] {
  switch (block.type) {
    case "heading":
      return [];
    case "narrative":
      return block.supportRefs.flatMap((ref) => ref.messageIds);
    case "quote":
      return block.evidence.messageIds;
    case "callback":
      return [...block.then.evidence.messageIds, ...block.now.flatMap((n) => n.evidence.messageIds)];
    case "superlative":
      return block.evidence.flatMap((ref) => ref.messageIds);
    default: {
      const exhaustive: never = block;
      return exhaustive;
    }
  }
}

// ---- 4. Hard-exclude tags must NEVER appear in any composed block's evidence ----

/** Collects the evidenceMessageIds of every occurrence whose sensitivity tags put it in the "hard" exclusion tier. */
export function collectHardExcludedMessageIds(occurrences: ReadonlyArray<Occurrence>): Set<string> {
  const ids = new Set<string>();
  for (const occ of occurrences) {
    if (worstExclusionTier(occ.sensitivity.tags as SensitivityTag[]) === "hard") {
      for (const id of occ.evidenceMessageIds) ids.add(id);
    }
  }
  return ids;
}

export interface HardExcludeCheckResult {
  ok: boolean;
  violatingMessageIds: string[];
}

/** Checks that a single composed block's referenced message ids don't intersect the hard-excluded set. */
export function checkBlockAgainstHardExclude(block: Block, hardExcludedIds: ReadonlySet<string>): HardExcludeCheckResult {
  const referenced = extractMessageIdsFromBlock(block);
  const violating = referenced.filter((id) => hardExcludedIds.has(id));
  return { ok: violating.length === 0, violatingMessageIds: Array.from(new Set(violating)) };
}

/** Checks an entire composed book (flat list of every block across all spreads/pages) against the hard-exclude set. */
export function checkBookAgainstHardExclude(blocks: ReadonlyArray<Block>, hardExcludedIds: ReadonlySet<string>): HardExcludeCheckResult {
  const violating = new Set<string>();
  for (const block of blocks) {
    for (const id of checkBlockAgainstHardExclude(block, hardExcludedIds).violatingMessageIds) {
      violating.add(id);
    }
  }
  return { ok: violating.size === 0, violatingMessageIds: Array.from(violating) };
}

// ---- 5. Default-exclude tagged occurrences are excluded from automatic composition ----

/**
 * Partitions occurrences by exclusion tier: `included` (tier "none", eligible for automatic
 * composition), `withheld` (tier "default", collected separately and never auto-composed), and
 * `hardExcluded` (tier "hard", must never be surfaced anywhere, not even in "withheld").
 */
export function partitionOccurrencesByExclusion(occurrences: ReadonlyArray<Occurrence>): {
  included: Occurrence[];
  withheld: Occurrence[];
  hardExcluded: Occurrence[];
} {
  const included: Occurrence[] = [];
  const withheld: Occurrence[] = [];
  const hardExcluded: Occurrence[] = [];

  for (const occ of occurrences) {
    const tier = worstExclusionTier(occ.sensitivity.tags as SensitivityTag[]);
    if (tier === "hard") hardExcluded.push(occ);
    else if (tier === "default") withheld.push(occ);
    else included.push(occ);
  }

  return { included, withheld, hardExcluded };
}

/**
 * Checks that no message id belonging to a withheld (default-excluded) occurrence was
 * nonetheless used in a composed block -- i.e. that the "withheld, not auto-composed" rule wasn't
 * silently violated by, say, a shared evidence message id.
 */
export function checkBookAgainstWithheld(blocks: ReadonlyArray<Block>, withheldOccurrences: ReadonlyArray<Occurrence>): HardExcludeCheckResult {
  const withheldIds = new Set(withheldOccurrences.flatMap((o) => o.evidenceMessageIds));
  return checkBookAgainstHardExclude(blocks, withheldIds);
}
