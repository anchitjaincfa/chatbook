/**
 * Stage 2: for one chunk, call the model to extract structured `Occurrence`s (running jokes,
 * rivalries, nicknames, predictions, events, quote candidates) -- the "occurrence ledger" for that
 * chunk. Requires a live model call (see model-client.ts header for local credential requirements).
 */

import { OccurrenceLedgerSchema, type Chunk, type Occurrence, type OccurrenceLedger } from "../../contracts/pipeline";
import { OCCURRENCE_CATEGORIES } from "../../contracts/pipeline";
import { HARD_EXCLUDE_TAGS, DEFAULT_EXCLUDE_TAGS } from "../../contracts/safety";
import type { Message } from "../../contracts/messages";
import { EXTRACTION_MODEL, generateStructured, type UsageTally } from "./model-client";

const SYSTEM_PROMPT = `You are the extraction stage of a pipeline that turns a group chat export into a printed
photo-book. You read one chunk of chat messages and extract a structured "occurrence ledger" of
recurring or notable moments: running jokes, rivalries, nicknames, predictions, events, and quote
candidates worth reprinting.

Follow these rules exactly:

1. ONLY cite message IDs that are present in the chunk you were given. Never invent a message ID,
   never cite one from outside the supplied chunk, and never renumber or guess an ID.
2. NEVER fabricate quotes or facts. Every "neutralSummary" must be strictly derivable from the
   text of the cited messages. If you are not sure something happened, do not report it as an
   occurrence.
3. Assess "sensitivity" HONESTLY for every occurrence, even if that means tagging something and
   lowering its visibility. Do not omit an occurrence just because it might be sensitive -- tag it
   instead. Sensitivity tags fall into two tiers, and you must use the exact tag strings:
   - Tags that make content NEVER shown downstream at all: ${HARD_EXCLUDE_TAGS.join(", ")}
   - Tags that make content withheld from automatic use, but reviewable on request: ${DEFAULT_EXCLUDE_TAGS.join(", ")}
   Use an empty tags array with high confidence only when you are confident nothing sensitive is present.
4. "motif" is a short (<=80 char) provisional label used later to cluster the same recurring joke
   or rivalry across chunks -- keep it stable and specific (e.g. "Godfather Bowl rivalry", not just
   "rivalry"). Include any alternate names/spellings you see as "aliases".
5. "category" must be one of: ${OCCURRENCE_CATEGORIES.join(", ")}.
6. "participantIds" should be the sender names (exactly as they appear in the messages) involved.
7. "timestampRange" is [earliest, latest] ISO timestamp among the evidence messages for this occurrence.
8. Only extract occurrences that are actually interesting for a keepsake book -- skip routine
   logistics chatter unless it's itself part of a running bit (e.g. someone always being late).

Return ONLY the structured ledger. Do not add commentary outside the schema.`;

function formatMessagesForPrompt(messages: Message[]): string {
  return messages
    .map((m) => `[${m.id}] (${m.timestamp}) ${m.sender}: ${m.text}${m.isSystemMessage ? " [system]" : ""}`)
    .join("\n");
}

function buildUserPrompt(chunk: Chunk, messages: Message[]): string {
  return `Chunk index: ${chunk.chunkIndex}
This chunk has ${messages.length} messages. ${chunk.overlapMessageIds.length} of them (at the start)
are shared with the previous chunk for context -- you may still extract occurrences from them, but
avoid re-reporting something you already know was fully captured by the previous chunk's own
non-overlapping messages if it's not developed further here.

Valid message IDs for this chunk (cite ONLY from this list):
${chunk.messageIds.join(", ")}

Messages:
${formatMessagesForPrompt(messages)}`;
}

export interface ExtractOccurrencesResult {
  ledger: OccurrenceLedger;
  usage: UsageTally;
  /** Occurrences the model returned that were dropped because they cited an out-of-chunk message id or a bad chunkIndex. */
  droppedInvalidCount: number;
}

/**
 * Pure post-filter: drops any occurrence that cites a message ID not present in `allowedIds`, or
 * whose evidenceMessageIds array is empty after filtering, or whose chunkIndex doesn't match. Kept
 * separate from `extractOccurrences` so it's unit-testable without a live model call.
 */
export function filterValidOccurrences(
  ledger: OccurrenceLedger,
  allowedIds: ReadonlySet<string>,
  chunkIndex: number
): { ledger: OccurrenceLedger; droppedCount: number } {
  const kept: Occurrence[] = [];
  let dropped = 0;

  for (const occ of ledger.occurrences) {
    if (occ.chunkIndex !== chunkIndex) {
      dropped++;
      continue;
    }
    const validEvidence = occ.evidenceMessageIds.filter((id) => allowedIds.has(id));
    if (validEvidence.length === 0) {
      dropped++;
      continue;
    }
    kept.push(validEvidence.length === occ.evidenceMessageIds.length ? occ : { ...occ, evidenceMessageIds: validEvidence });
  }

  return { ledger: { occurrences: kept }, droppedCount: dropped };
}

/**
 * Calls the extraction model for one chunk and returns a validated, filtered occurrence ledger.
 * `messages` must be the resolved Message objects for `chunk.messageIds` (see extract.ts's
 * `resolveChunkMessages`).
 */
export async function extractOccurrences(chunk: Chunk, messages: Message[]): Promise<ExtractOccurrencesResult> {
  const allowedIds = new Set(chunk.messageIds);

  const { object, usage } = await generateStructured({
    stage: "ledger",
    model: EXTRACTION_MODEL,
    schema: OccurrenceLedgerSchema,
    system: SYSTEM_PROMPT,
    prompt: buildUserPrompt(chunk, messages),
  });

  // Belt-and-suspenders re-validation, even though generateObject already schema-guided the output.
  const parsed = OccurrenceLedgerSchema.parse(object);

  const { ledger, droppedCount } = filterValidOccurrences(parsed, allowedIds, chunk.chunkIndex);

  return { ledger, usage, droppedInvalidCount: droppedCount };
}
