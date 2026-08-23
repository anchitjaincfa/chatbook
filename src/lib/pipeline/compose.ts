/**
 * Stage 5: assemble verified callbacks + non-excluded occurrences + clusters into a schema-valid
 * `BookDocument` -- exactly 12 spreads / 24 pages, using the 5 fixed templates, grouped into
 * chapters. Calls the (stronger) reasoning model once to draft chapter titles / narrative text /
 * callback connective text / superlative rationales, but NEVER trusts the model for evidence: every
 * block's supportRefs/evidence are built by this module directly from the real Occurrence/Message
 * data, and every literal quote is verbatim source text (only `.trim()`ed). The model supplies
 * prose only. Drafted text that trips a guards.ts heuristic is swapped for a deterministic,
 * evidence-grounded fallback sentence rather than failing the whole run.
 *
 * Returns the composed `BookDocument` plus the "withheld" collection (default-excluded occurrences
 * never shown automatically) as a separate value, per the architecture -- withheld content is never
 * part of the BookDocument itself.
 */

import { z } from "zod";
import {
  BLOCK_TEXT_LIMITS,
  BookDocumentSchema,
  PRINT_PRESET,
  type Block,
  type BookDocument,
  type CallbackMoment,
  type Chapter,
  type EvidenceRef,
  type Page,
  type Person,
  type Spread,
  type SpreadTemplate,
  type TextSupportKind,
} from "../../contracts/book-document";
import type { Cluster, Occurrence, VerifiedCallback } from "../../contracts/pipeline";
import type { Message } from "../../contracts/messages";
import { REASONING_MODEL, generateStructured, emptyUsageTally, type UsageTally } from "./model-client";
import {
  checkBookAgainstHardExclude,
  checkBookAgainstWithheld,
  collectHardExcludedMessageIds,
  flagUnsupportedClaim,
  guardSuperlativeEvidence,
  partitionOccurrencesByExclusion,
} from "./guards";

// ---- Person id helper (also used by run.ts to build the `people` array from ParsedChat.participants) ----

export function slugifyPersonId(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-+|-+$)/g, "");
  return slug.length > 0 ? slug : "unknown";
}

function personIdForSender(sender: string, people: ReadonlyArray<Person>): string {
  const match = people.find((p) => p.displayName.toLowerCase() === sender.toLowerCase());
  return match ? match.id : slugifyPersonId(sender);
}

// ---- Storylines: the unit of content compose.ts arranges into spreads ----

interface CallbackStoryline {
  kind: "callback";
  id: string;
  cluster: Cluster;
  verifiedCallback: VerifiedCallback;
  thenOccurrence: Occurrence;
  nowOccurrences: Occurrence[];
  richness: number;
  earliestTimestamp: string;
}

interface MomentStoryline {
  kind: "moment";
  id: string;
  occurrence: Occurrence;
  richness: number;
  earliestTimestamp: string;
}

type Storyline = CallbackStoryline | MomentStoryline;

function storylineOccurrences(s: Storyline): Occurrence[] {
  return s.kind === "callback" ? [s.thenOccurrence, ...s.nowOccurrences] : [s.occurrence];
}

/**
 * Builds the ranked list of "storylines" (things that can become book content) from non-excluded
 * occurrences: a verified callback cluster becomes one `callback` storyline (only if EVERY member
 * occurrence of that cluster is itself non-excluded); every other included occurrence becomes its
 * own standalone `moment` storyline. Pure and deterministic.
 */
export function buildStorylines(includedOccurrences: ReadonlyArray<Occurrence>, clusters: ReadonlyArray<Cluster>, verifiedCallbacks: ReadonlyArray<VerifiedCallback>): Storyline[] {
  const occurrenceById = new Map(includedOccurrences.map((o) => [o.id, o] as const));
  const clusterById = new Map(clusters.map((c) => [c.id, c] as const));
  const usedOccurrenceIds = new Set<string>();
  const storylines: Storyline[] = [];

  const sortedCallbacks = [...verifiedCallbacks].sort((a, b) => (a.clusterId < b.clusterId ? -1 : a.clusterId > b.clusterId ? 1 : 0));

  for (const vc of sortedCallbacks) {
    if (!vc.verified) continue;
    const cluster = clusterById.get(vc.clusterId);
    if (!cluster) continue;

    const members = cluster.occurrenceIds.map((id) => occurrenceById.get(id));
    if (members.some((m) => !m)) continue; // some cluster member is excluded -> not eligible as a callback
    const resolvedMembers = members as Occurrence[];

    const thenOccurrence = occurrenceById.get(cluster.earliestOccurrenceId);
    if (!thenOccurrence) continue;
    const nowOccurrences = resolvedMembers.filter((m) => m.id !== thenOccurrence.id);
    if (nowOccurrences.length === 0) continue;

    storylines.push({
      kind: "callback",
      id: cluster.id,
      cluster,
      verifiedCallback: vc,
      thenOccurrence,
      nowOccurrences,
      richness: resolvedMembers.length * 2,
      earliestTimestamp: thenOccurrence.timestampRange[0],
    });
    for (const m of resolvedMembers) usedOccurrenceIds.add(m.id);
  }

  const sortedOccurrences = [...includedOccurrences].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const occ of sortedOccurrences) {
    if (usedOccurrenceIds.has(occ.id)) continue;
    storylines.push({
      kind: "moment",
      id: occ.id,
      occurrence: occ,
      richness: occ.evidenceMessageIds.length,
      earliestTimestamp: occ.timestampRange[0],
    });
  }

  storylines.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "callback" ? -1 : 1;
    if (b.richness !== a.richness) return b.richness - a.richness;
    if (a.earliestTimestamp !== b.earliestTimestamp) return a.earliestTimestamp < b.earliestTimestamp ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  return storylines;
}

// ---- Spread skeleton planning (pure, deterministic, no model call) ----

export interface SpreadPlan {
  id: string;
  chapterKey: string;
  template: SpreadTemplate;
  /** Storyline ids feeding this spread's content. Empty for superlatives (built separately from all storylines). */
  storylineIds: string[];
}

const CHAPTER_COUNT = 4;
const SPREADS_PER_CHAPTER = 3;
if (CHAPTER_COUNT * SPREADS_PER_CHAPTER !== PRINT_PRESET.spreadCount) {
  throw new Error(`compose: CHAPTER_COUNT * SPREADS_PER_CHAPTER must equal PRINT_PRESET.spreadCount (${PRINT_PRESET.spreadCount})`);
}

/**
 * Fixed layout: 4 chapters x 3 spreads = 12 spreads total (the print preset's fixed spread count).
 * Every chapter opens with "chapter-opener"; the very last spread is always "superlatives". Content
 * assignment cycles deterministically through the ranked storyline list, reusing storylines rather
 * than leaving a spread emptied out when there isn't much source content. Pure/testable without a
 * model call.
 */
export function planSpreads(storylines: ReadonlyArray<Storyline>): SpreadPlan[] {
  if (storylines.length === 0) {
    throw new Error("compose: planSpreads requires at least one storyline (no non-excluded occurrences to build a book from).");
  }

  const callbackStorylines = storylines.filter((s): s is CallbackStoryline => s.kind === "callback");
  const momentStorylines = storylines.filter((s): s is MomentStoryline => s.kind === "moment");

  let callbackCursor = 0;
  const nextCallback = (): CallbackStoryline | undefined => {
    if (callbackStorylines.length === 0) return undefined;
    const s = callbackStorylines[callbackCursor % callbackStorylines.length];
    callbackCursor++;
    return s;
  };

  let contentCursor = 0;
  const nextContent = (): Storyline => {
    const s = storylines[contentCursor % storylines.length];
    contentCursor++;
    return s;
  };

  let momentCursor = 0;
  const nextMoment = (): Storyline => {
    if (momentStorylines.length === 0) return nextContent();
    const s = momentStorylines[momentCursor % momentStorylines.length];
    momentCursor++;
    return s;
  };

  const plans: SpreadPlan[] = [];
  let spreadNum = 0;

  for (let c = 0; c < CHAPTER_COUNT; c++) {
    const chapterKey = `ch-${c + 1}`;
    const isLastChapter = c === CHAPTER_COUNT - 1;

    spreadNum++;
    const opener = storylines[(c * 2) % storylines.length];
    plans.push({ id: `sp-${String(spreadNum).padStart(2, "0")}`, chapterKey, template: "chapter-opener", storylineIds: [opener.id] });

    spreadNum++;
    const cb = nextCallback();
    if (cb) {
      plans.push({ id: `sp-${String(spreadNum).padStart(2, "0")}`, chapterKey, template: "then-now", storylineIds: [cb.id] });
    } else {
      const a = nextContent();
      const b = nextContent();
      plans.push({ id: `sp-${String(spreadNum).padStart(2, "0")}`, chapterKey, template: "quote-grid", storylineIds: [a.id, b.id] });
    }

    spreadNum++;
    if (isLastChapter) {
      plans.push({ id: `sp-${String(spreadNum).padStart(2, "0")}`, chapterKey, template: "superlatives", storylineIds: [] });
    } else {
      const m = nextMoment();
      plans.push({ id: `sp-${String(spreadNum).padStart(2, "0")}`, chapterKey, template: "moment", storylineIds: [m.id] });
    }
  }

  return plans;
}

// ---- Superlative planning (pure, deterministic) ----

interface SuperlativePlan {
  key: string;
  categoryLabel: string;
  winnerIds: string[];
  evidence: EvidenceRef[];
  basisOccurrences: Occurrence[];
}

const CATEGORY_LABELS: Record<Occurrence["category"], string> = {
  running_joke: "Running Bit Champion",
  rivalry: "Fiercest Rival",
  nickname: "Best Nickname",
  prediction: "Boldest Prediction",
  event: "Most Memorable Moment",
  quote_candidate: "Most Quotable",
};

/** Builds >=1 EvidenceRef per occurrence, guaranteeing distinct primaryMessageId values across the result. */
function evidenceRefsFromOccurrences(occurrences: ReadonlyArray<Occurrence>, max: number): EvidenceRef[] {
  const refs: EvidenceRef[] = [];
  const usedPrimary = new Set<string>();
  for (const occ of occurrences) {
    const candidate = occ.evidenceMessageIds.find((id) => !usedPrimary.has(id));
    if (!candidate) continue;
    usedPrimary.add(candidate);
    refs.push({ primaryMessageId: candidate, messageIds: occ.evidenceMessageIds });
    if (refs.length >= max) break;
  }
  return refs;
}

/**
 * Groups all storyline occurrences by (category, lead participant) and keeps groups whose combined
 * evidence spans >=2 distinct messages -- exactly the guardSuperlativeEvidence requirement. Falls
 * back to pairing the two richest occurrences overall if no group qualifies (e.g. very sparse
 * input), and returns [] only if fewer than 2 occurrences exist in total (composeBook rejects that
 * case earlier).
 */
export function planSuperlatives(storylines: ReadonlyArray<Storyline>, maxBlocks = 4): SuperlativePlan[] {
  const allOccurrences = storylines.flatMap(storylineOccurrences);

  const groups = new Map<string, { category: Occurrence["category"]; participantId: string; occurrences: Occurrence[] }>();
  for (const occ of allOccurrences) {
    const lead = occ.participantIds[0];
    if (!lead) continue;
    const key = `${occ.category}::${lead.toLowerCase()}`;
    const g = groups.get(key);
    if (g) g.occurrences.push(occ);
    else groups.set(key, { category: occ.category, participantId: lead, occurrences: [occ] });
  }

  const candidates = Array.from(groups.entries())
    .map(([key, g]) => {
      const evidence = evidenceRefsFromOccurrences(g.occurrences, 4);
      return { key, category: g.category, participantId: g.participantId, occurrences: g.occurrences, evidence };
    })
    .filter((c) => c.evidence.length >= 2);

  candidates.sort((a, b) => {
    if (b.occurrences.length !== a.occurrences.length) return b.occurrences.length - a.occurrences.length;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });

  if (candidates.length > 0) {
    return candidates.slice(0, maxBlocks).map((c) => ({
      key: c.key,
      categoryLabel: CATEGORY_LABELS[c.category],
      winnerIds: [slugifyPersonId(c.participantId)],
      evidence: c.evidence,
      basisOccurrences: c.occurrences,
    }));
  }

  // Fallback: no participant/category group had >=2 distinct evidence messages. Pair the two
  // richest distinct occurrences overall so at least one valid superlative block exists.
  const rankedOccurrences = [...allOccurrences].sort((a, b) => b.evidenceMessageIds.length - a.evidenceMessageIds.length || (a.id < b.id ? -1 : 1));
  const evidence = evidenceRefsFromOccurrences(rankedOccurrences, 4);
  if (evidence.length < 2) return [];
  return [
    {
      key: "overall::memorable",
      categoryLabel: CATEGORY_LABELS.event,
      winnerIds: Array.from(new Set(rankedOccurrences.slice(0, 2).flatMap((o) => o.participantIds.slice(0, 1).map(slugifyPersonId)))),
      evidence,
      basisOccurrences: rankedOccurrences.slice(0, evidence.length),
    },
  ];
}

// ---- Draft manifest: what text the model needs to write, and deterministic fallbacks for each ----

interface DraftItemSpec {
  id: string;
  maxLength: number;
  contextLines: string[];
  fallback: string;
}

const DraftItemSchema = z.object({ id: z.string().min(1), text: z.string().min(1) });
const ComposeDraftSchema = z.object({
  bookTitle: z.string().min(1),
  bookSubtitle: z.string().min(1).optional(),
  items: z.array(DraftItemSchema),
});
type ComposeDraft = z.infer<typeof ComposeDraftSchema>;

function occurrenceContextLine(occ: Occurrence): string {
  return `[${occ.category}] ${occ.participantIds.join(", ")}: ${occ.neutralSummary} (evidence: ${occ.evidenceMessageIds.join(", ")})`;
}

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

function fallbackNarrativeText(occurrences: ReadonlyArray<Occurrence>): string {
  const who = Array.from(new Set(occurrences.flatMap((o) => o.participantIds))).slice(0, 3).join(", ") || "the group";
  const motifs = Array.from(new Set(occurrences.map((o) => o.motif))).slice(0, 2).join("; ");
  const count = occurrences.reduce((n, o) => n + o.evidenceMessageIds.length, 0);
  const start = dateOnly(occurrences[0]?.timestampRange[0] ?? "");
  const end = dateOnly(occurrences[occurrences.length - 1]?.timestampRange[1] ?? occurrences[0]?.timestampRange[1] ?? "");
  return `${who} — ${motifs}. ${count} logged messages, ${start} through ${end}.`;
}

function fallbackConnectiveText(then: Occurrence, now: ReadonlyArray<Occurrence>): string {
  const end = dateOnly(now[now.length - 1]?.timestampRange[1] ?? then.timestampRange[1]);
  return `Referenced again ${now.length} time(s), from ${dateOnly(then.timestampRange[0])} through ${end}.`;
}

function fallbackRationaleText(occurrences: ReadonlyArray<Occurrence>): string {
  const dates = new Set(occurrences.flatMap((o) => [dateOnly(o.timestampRange[0]), dateOnly(o.timestampRange[1])]));
  return `${occurrences.length} logged moments across ${dates.size} distinct dates.`;
}

function fallbackHeading(text: string, maxLen: number): string {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : "Untitled";
}

// ---- Main compose orchestration ----

export interface ComposeInput {
  occurrences: Occurrence[];
  clusters: Cluster[];
  verifiedCallbacks: VerifiedCallback[];
  people: Person[];
  messagesById: Map<string, Message>;
  sourceMeta: { digest: string; messageCount: number; dateRange: [string, string] };
  bookTitle?: string;
  bookSubtitle?: string;
}

export interface ComposeResult {
  book: BookDocument;
  withheld: Occurrence[];
  usage: UsageTally;
}

function isQuoteEligible(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= BLOCK_TEXT_LIMITS.quoteText;
}

function pickQuoteMessage(occ: Occurrence, messagesById: Map<string, Message>, exclude: ReadonlySet<string> = new Set()): Message | undefined {
  for (const id of occ.evidenceMessageIds) {
    if (exclude.has(id)) continue;
    const m = messagesById.get(id);
    if (m && isQuoteEligible(m.text)) return m;
  }
  return undefined;
}

function quoteBlock(message: Message, people: ReadonlyArray<Person>): Block {
  return {
    type: "quote",
    text: message.text.trim(),
    speakerId: personIdForSender(message.sender, people),
    timestamp: message.timestamp,
    evidence: { primaryMessageId: message.id, messageIds: [message.id] },
  };
}

function callbackMomentFromMessage(message: Message, people: ReadonlyArray<Person>): CallbackMoment {
  return {
    quote: message.text.trim(),
    speakerId: personIdForSender(message.sender, people),
    timestamp: message.timestamp,
    evidence: { primaryMessageId: message.id, messageIds: [message.id] },
  };
}

/**
 * Applies the unsupported-claim guard to a drafted sentence; if it's flagged, swaps in the
 * deterministic fallback and downgrades supportKind to "computed_fact" (the fallback is always a
 * literal count/date derivation, never model opinion).
 */
function finalizeText(candidate: string, supportKind: TextSupportKind, fallback: string): { text: string; supportKind: TextSupportKind } {
  const check = flagUnsupportedClaim(candidate, supportKind);
  if (!check.flagged) return { text: candidate, supportKind };
  return { text: fallback, supportKind: "computed_fact" };
}

export async function composeBook(input: ComposeInput): Promise<ComposeResult> {
  const { included, withheld } = partitionOccurrencesByExclusion(input.occurrences);
  if (included.length === 0) {
    throw new Error("compose: no non-excluded occurrences available to build a book from.");
  }

  const storylines = buildStorylines(included, input.clusters, input.verifiedCallbacks);
  const storylineById = new Map(storylines.map((s) => [s.id, s] as const));
  const plans = planSpreads(storylines);
  const superlativePlans = planSuperlatives(storylines);

  const chapterKeys = Array.from(new Set(plans.map((p) => p.chapterKey)));

  // ---- Build the draft manifest ----
  const items: DraftItemSpec[] = [];

  for (const chapterKey of chapterKeys) {
    const firstSpread = plans.find((p) => p.chapterKey === chapterKey && p.template === "chapter-opener");
    const occs = firstSpread ? storylineOccurrences(storylineById.get(firstSpread.storylineIds[0])!) : [];
    items.push({
      id: `chapter:${chapterKey}:title`,
      maxLength: BLOCK_TEXT_LIMITS.heading,
      contextLines: occs.map(occurrenceContextLine),
      fallback: fallbackHeading(occs[0]?.motif ?? chapterKey, BLOCK_TEXT_LIMITS.heading),
    });
  }

  for (const plan of plans) {
    const occsForPlan = plan.storylineIds.flatMap((id) => storylineOccurrences(storylineById.get(id)!));

    if (plan.template === "chapter-opener") {
      items.push({
        id: `spread:${plan.id}:heading`,
        maxLength: BLOCK_TEXT_LIMITS.heading,
        contextLines: occsForPlan.map(occurrenceContextLine),
        fallback: fallbackHeading(occsForPlan[0]?.motif ?? plan.id, BLOCK_TEXT_LIMITS.heading),
      });
      items.push({
        id: `spread:${plan.id}:narrative-left`,
        maxLength: BLOCK_TEXT_LIMITS.narrative,
        contextLines: occsForPlan.map(occurrenceContextLine),
        fallback: fallbackNarrativeText(occsForPlan),
      });
      items.push({
        id: `spread:${plan.id}:narrative-right`,
        maxLength: BLOCK_TEXT_LIMITS.narrative,
        contextLines: occsForPlan.map(occurrenceContextLine),
        fallback: fallbackNarrativeText(occsForPlan),
      });
    } else if (plan.template === "then-now") {
      const storyline = storylineById.get(plan.storylineIds[0]) as CallbackStoryline;
      const basisOccs = [storyline.thenOccurrence, ...storyline.nowOccurrences];
      items.push({
        id: `spread:${plan.id}:heading`,
        maxLength: BLOCK_TEXT_LIMITS.heading,
        contextLines: basisOccs.map(occurrenceContextLine),
        fallback: fallbackHeading(storyline.cluster.motif, BLOCK_TEXT_LIMITS.heading),
      });
      items.push({
        id: `spread:${plan.id}:callback-title`,
        maxLength: BLOCK_TEXT_LIMITS.superlativeTitle,
        contextLines: basisOccs.map(occurrenceContextLine),
        fallback: fallbackHeading(storyline.cluster.motif, BLOCK_TEXT_LIMITS.superlativeTitle),
      });
      items.push({
        id: `spread:${plan.id}:connective`,
        maxLength: BLOCK_TEXT_LIMITS.callbackConnective,
        contextLines: basisOccs.map(occurrenceContextLine),
        fallback: fallbackConnectiveText(storyline.thenOccurrence, storyline.nowOccurrences),
      });
      items.push({
        id: `spread:${plan.id}:narrative-right`,
        maxLength: BLOCK_TEXT_LIMITS.narrative,
        contextLines: basisOccs.map(occurrenceContextLine),
        fallback: fallbackNarrativeText(basisOccs),
      });
    } else if (plan.template === "moment") {
      items.push({
        id: `spread:${plan.id}:heading`,
        maxLength: BLOCK_TEXT_LIMITS.heading,
        contextLines: occsForPlan.map(occurrenceContextLine),
        fallback: fallbackHeading(occsForPlan[0]?.motif ?? plan.id, BLOCK_TEXT_LIMITS.heading),
      });
      items.push({
        id: `spread:${plan.id}:narrative`,
        maxLength: BLOCK_TEXT_LIMITS.narrative,
        contextLines: occsForPlan.map(occurrenceContextLine),
        fallback: fallbackNarrativeText(occsForPlan),
      });
    } else if (plan.template === "superlatives") {
      items.push({
        id: `spread:${plan.id}:heading`,
        maxLength: BLOCK_TEXT_LIMITS.heading,
        contextLines: [],
        fallback: "League Superlatives",
      });
      superlativePlans.forEach((sp, i) => {
        items.push({
          id: `spread:${plan.id}:superlative-${i}-title`,
          maxLength: BLOCK_TEXT_LIMITS.superlativeTitle,
          contextLines: sp.basisOccurrences.map(occurrenceContextLine),
          fallback: sp.categoryLabel,
        });
        items.push({
          id: `spread:${plan.id}:superlative-${i}-rationale`,
          maxLength: BLOCK_TEXT_LIMITS.superlativeRationale,
          contextLines: sp.basisOccurrences.map(occurrenceContextLine),
          fallback: fallbackRationaleText(sp.basisOccurrences),
        });
      });
    }
    // quote-grid spreads need no drafted text -- their blocks are literal quotes only.
  }

  // ---- Call the model once for the whole draft ----
  const draft = await draftBookText(items, chapterKeys, plans);
  const draftMap = new Map(draft.items.map((it) => [it.id, it.text] as const));

  const getText = (spec: DraftItemSpec): string => {
    const raw = draftMap.get(spec.id);
    const candidate = raw && raw.trim().length > 0 ? raw.trim() : spec.fallback;
    return candidate.length > spec.maxLength ? candidate.slice(0, spec.maxLength) : candidate;
  };
  const specById = new Map(items.map((it) => [it.id, it] as const));

  // ---- Assemble chapters + spreads ----
  const chapters: Chapter[] = chapterKeys.map((chapterKey) => {
    const spec = specById.get(`chapter:${chapterKey}:title`)!;
    return {
      id: chapterKey,
      title: fallbackHeading(getText(spec), BLOCK_TEXT_LIMITS.heading),
      spreadIds: plans.filter((p) => p.chapterKey === chapterKey).map((p) => p.id),
    };
  });

  const spreads: Spread[] = plans.map((plan) => buildSpread(plan, storylineById, specById, getText, superlativePlans, input.messagesById, input.people));

  const bookTitle = input.bookTitle ?? fallbackHeading(draft.bookTitle, BLOCK_TEXT_LIMITS.heading * 2);
  const bookSubtitle = input.bookSubtitle ?? draft.bookSubtitle;

  const people = input.people;

  const book: BookDocument = {
    schemaVersion: 1,
    source: input.sourceMeta,
    metadata: {
      title: bookTitle,
      subtitle: bookSubtitle,
      locale: "en-US",
    },
    printPreset: PRINT_PRESET,
    people,
    chapters,
    spreads,
  };

  // ---- Final safety-net guard pass over the whole assembled book ----
  const allBlocks = spreads.flatMap((s) => s.pages.flatMap((p) => p.blocks));

  const hardExcludedIds = collectHardExcludedMessageIds(input.occurrences);
  const hardCheck = checkBookAgainstHardExclude(allBlocks, hardExcludedIds);
  if (!hardCheck.ok) {
    throw new Error(`compose: hard-excluded message id(s) leaked into composed book: ${hardCheck.violatingMessageIds.join(", ")}`);
  }

  const withheldCheck = checkBookAgainstWithheld(allBlocks, withheld);
  if (!withheldCheck.ok) {
    throw new Error(`compose: default-excluded (withheld) message id(s) leaked into composed book: ${withheldCheck.violatingMessageIds.join(", ")}`);
  }

  for (const block of allBlocks) {
    if (block.type === "superlative") {
      const evCheck = guardSuperlativeEvidence(block.evidence);
      if (!evCheck.ok) {
        throw new Error(`compose: superlative block "${block.title}" failed evidence guard: ${evCheck.reason}`);
      }
    }
  }

  const validated = BookDocumentSchema.parse(book);

  return { book: validated, withheld, usage: draft.usage };
}

function buildSpread(
  plan: SpreadPlan,
  storylineById: Map<string, Storyline>,
  specById: Map<string, DraftItemSpec>,
  getText: (spec: DraftItemSpec) => string,
  superlativePlans: SuperlativePlan[],
  messagesById: Map<string, Message>,
  people: ReadonlyArray<Person>
): Spread {
  const occsForPlan = plan.storylineIds.flatMap((id) => storylineOccurrences(storylineById.get(id)!));
  const evidenceRefsFor = (occs: Occurrence[], max = 4): EvidenceRef[] => evidenceRefsFromOccurrences(occs, max);

  let leftBlocks: Block[] = [];
  let rightBlocks: Block[] = [];

  if (plan.template === "chapter-opener") {
    const headingSpec = specById.get(`spread:${plan.id}:heading`)!;
    const leftSpec = specById.get(`spread:${plan.id}:narrative-left`)!;
    const rightSpec = specById.get(`spread:${plan.id}:narrative-right`)!;
    const leftFinal = finalizeText(getText(leftSpec), "source_supported", leftSpec.fallback);
    const rightFinal = finalizeText(getText(rightSpec), "source_supported", rightSpec.fallback);
    const refs = evidenceRefsFor(occsForPlan);
    const safeRefs = refs.length > 0 ? refs : [{ primaryMessageId: occsForPlan[0]?.evidenceMessageIds[0] ?? "unknown", messageIds: occsForPlan[0]?.evidenceMessageIds ?? [] }];

    leftBlocks = [
      { type: "heading", text: fallbackHeading(getText(specById.get(`chapter:${plan.chapterKey}:title`)!), BLOCK_TEXT_LIMITS.heading) },
      { type: "narrative", text: leftFinal.text, supportKind: leftFinal.supportKind, supportRefs: safeRefs },
    ];
    rightBlocks = [
      { type: "heading", text: fallbackHeading(getText(headingSpec), BLOCK_TEXT_LIMITS.heading) },
      { type: "narrative", text: rightFinal.text, supportKind: rightFinal.supportKind, supportRefs: safeRefs },
    ];
  } else if (plan.template === "then-now") {
    const storyline = storylineById.get(plan.storylineIds[0]) as CallbackStoryline;
    const thenMessage = messagesById.get(storyline.verifiedCallback.thenMessageId) ?? messagesById.get(storyline.thenOccurrence.evidenceMessageIds[0]);
    const nowMessages = storyline.verifiedCallback.nowMessageIds
      .map((id) => messagesById.get(id))
      .filter((m): m is Message => Boolean(m));
    const resolvedNowMessages = nowMessages.length > 0 ? nowMessages : storyline.nowOccurrences.flatMap((o) => {
      const m = messagesById.get(o.evidenceMessageIds[0]);
      return m ? [m] : [];
    });

    const headingSpec = specById.get(`spread:${plan.id}:heading`)!;
    const titleSpec = specById.get(`spread:${plan.id}:callback-title`)!;
    const connectiveSpec = specById.get(`spread:${plan.id}:connective`)!;
    const rightNarrativeSpec = specById.get(`spread:${plan.id}:narrative-right`)!;

    const connectiveFinal = finalizeText(getText(connectiveSpec), "source_supported", connectiveSpec.fallback);

    const callbackBlock: Block = thenMessage && resolvedNowMessages.length > 0
      ? {
          type: "callback",
          title: fallbackHeading(getText(titleSpec), BLOCK_TEXT_LIMITS.superlativeTitle),
          then: callbackMomentFromMessage(thenMessage, people),
          now: resolvedNowMessages.map((m) => callbackMomentFromMessage(m, people)),
          connectiveText: connectiveFinal.text,
          supportKind: connectiveFinal.supportKind,
          verified: true,
        }
      : { type: "heading", text: fallbackHeading(getText(titleSpec), BLOCK_TEXT_LIMITS.heading) };

    leftBlocks = [{ type: "heading", text: fallbackHeading(getText(headingSpec), BLOCK_TEXT_LIMITS.heading) }, callbackBlock];

    const excludeIds = new Set([thenMessage?.id, ...resolvedNowMessages.map((m) => m.id)].filter((x): x is string => Boolean(x)));
    const rightOccs = [storyline.thenOccurrence, ...storyline.nowOccurrences];
    const rightQuoteMessage = rightOccs.map((o) => pickQuoteMessage(o, messagesById, excludeIds)).find((m) => m);
    const rightNarrativeFinal = finalizeText(getText(rightNarrativeSpec), "source_supported", rightNarrativeSpec.fallback);
    const refs = evidenceRefsFor(rightOccs);

    rightBlocks = [
      ...(rightQuoteMessage ? [quoteBlock(rightQuoteMessage, people)] : []),
      { type: "narrative", text: rightNarrativeFinal.text, supportKind: rightNarrativeFinal.supportKind, supportRefs: refs.length > 0 ? refs : [{ primaryMessageId: rightOccs[0].evidenceMessageIds[0], messageIds: rightOccs[0].evidenceMessageIds }] },
    ];
  } else if (plan.template === "quote-grid") {
    const [leftStoryline, rightStoryline] = plan.storylineIds.map((id) => storylineById.get(id)!);
    leftBlocks = buildQuoteGridSide(leftStoryline, messagesById, people);
    rightBlocks = buildQuoteGridSide(rightStoryline ?? leftStoryline, messagesById, people, leftBlocks);
  } else if (plan.template === "moment") {
    const headingSpec = specById.get(`spread:${plan.id}:heading`)!;
    const narrativeSpec = specById.get(`spread:${plan.id}:narrative`)!;
    const narrativeFinal = finalizeText(getText(narrativeSpec), "source_supported", narrativeSpec.fallback);
    const refs = evidenceRefsFor(occsForPlan);
    const safeRefs = refs.length > 0 ? refs : [{ primaryMessageId: occsForPlan[0].evidenceMessageIds[0], messageIds: occsForPlan[0].evidenceMessageIds }];

    leftBlocks = [
      { type: "heading", text: fallbackHeading(getText(headingSpec), BLOCK_TEXT_LIMITS.heading) },
      { type: "narrative", text: narrativeFinal.text, supportKind: narrativeFinal.supportKind, supportRefs: safeRefs },
    ];
    const quoteMessage = occsForPlan.map((o) => pickQuoteMessage(o, messagesById)).find((m) => m);
    rightBlocks = quoteMessage
      ? [quoteBlock(quoteMessage, people)]
      : [{ type: "narrative", text: narrativeFinal.text, supportKind: narrativeFinal.supportKind, supportRefs: safeRefs }];
  } else {
    // superlatives
    const headingSpec = specById.get(`spread:${plan.id}:heading`)!;
    const superlativeBlocks: Block[] = superlativePlans.map((sp, i) => {
      const titleSpec = specById.get(`spread:${plan.id}:superlative-${i}-title`)!;
      const rationaleSpec = specById.get(`spread:${plan.id}:superlative-${i}-rationale`)!;
      const rationaleFinal = finalizeText(getText(rationaleSpec), "source_supported", rationaleSpec.fallback);
      return {
        type: "superlative",
        title: fallbackHeading(getText(titleSpec), BLOCK_TEXT_LIMITS.superlativeTitle),
        winnerIds: sp.winnerIds,
        rationale: rationaleFinal.text,
        supportKind: rationaleFinal.supportKind,
        evidence: sp.evidence,
      };
    });

    const half = Math.ceil(superlativeBlocks.length / 2);
    leftBlocks = [{ type: "heading", text: fallbackHeading(getText(headingSpec), BLOCK_TEXT_LIMITS.heading) }, ...superlativeBlocks.slice(0, half)];
    rightBlocks = superlativeBlocks.slice(half).length > 0 ? superlativeBlocks.slice(half) : [{ type: "heading", text: "More Superlatives" }];
  }

  const pages: [Page, Page] = [
    { side: "left", blocks: leftBlocks },
    { side: "right", blocks: rightBlocks },
  ];

  return { id: plan.id, chapterId: plan.chapterKey, template: plan.template, pages };
}

function buildQuoteGridSide(storyline: Storyline, messagesById: Map<string, Message>, people: ReadonlyArray<Person>, avoid: Block[] = []): Block[] {
  const occs = storylineOccurrences(storyline);
  const usedIds = new Set(avoid.flatMap((b) => (b.type === "quote" ? [b.evidence.primaryMessageId] : [])));
  const blocks: Block[] = [];
  for (const occ of occs) {
    const message = pickQuoteMessage(occ, messagesById, usedIds);
    if (message) {
      blocks.push(quoteBlock(message, people));
      usedIds.add(message.id);
    }
    if (blocks.length >= 2) break;
  }
  if (blocks.length === 0) {
    const refs = evidenceRefsFromOccurrences(occs, 2);
    blocks.push({
      type: "narrative",
      text: fallbackNarrativeText(occs),
      supportKind: "computed_fact",
      supportRefs: refs.length > 0 ? refs : [{ primaryMessageId: occs[0].evidenceMessageIds[0], messageIds: occs[0].evidenceMessageIds }],
    });
  }
  return blocks;
}

async function draftBookText(items: DraftItemSpec[], chapterKeys: string[], plans: SpreadPlan[]): Promise<{ bookTitle: string; bookSubtitle?: string; items: { id: string; text: string }[]; usage: UsageTally }> {
  if (items.length === 0) {
    return { bookTitle: "Our Chat, The Book", items: [], usage: emptyUsageTally() };
  }

  const manifest = items
    .map((it) => `- id="${it.id}" max_chars=${it.maxLength}\n  context: ${it.contextLines.length > 0 ? it.contextLines.join(" / ") : "(no additional evidence -- keep generic and short)"}`)
    .join("\n");

  const system = `You draft short prose for a printed keepsake photo-book made from a group chat export. You are
given a manifest of text items to write (chapter titles, spread headings, narrative summaries,
callback connective sentences, superlative rationales, and an overall book title/subtitle). For
each item you are given the ONLY evidence you may draw on -- neutral summaries of real chat
occurrences with their categories and participants.

Rules:
1. Never invent a fact, quote, date, or event not present in the given context for that item.
2. Stay at or under each item's max_chars.
3. Avoid absolute claims ("always", "never"), unearned causation ("because"), unearned "started
   this" origin claims, and unearned superlatives ("the best/worst") UNLESS the item is explicitly
   a superlative rationale (those may make a comparative claim about the specific winner named in
   its own context, since that's the point of the block).
4. Warm, specific, magazine-caption tone. No hashtags, no emoji, no markdown formatting.
5. Return one item per manifest id, plus an overall "bookTitle" (and optionally "bookSubtitle") for
   the whole photo-book, capturing its overall flavor from the chapter titles' context.`;

  const prompt = `Chapters: ${chapterKeys.join(", ")}
Spreads: ${plans.map((p) => `${p.id}(${p.template})`).join(", ")}

Items to draft:
${manifest}`;

  const { object, usage } = await generateStructured({
    stage: "compose",
    model: REASONING_MODEL,
    schema: ComposeDraftSchema,
    system,
    prompt,
    timeoutMs: 120_000,
  });

  const parsed: ComposeDraft = ComposeDraftSchema.parse(object);
  return { bookTitle: parsed.bookTitle, bookSubtitle: parsed.bookSubtitle, items: parsed.items, usage };
}
