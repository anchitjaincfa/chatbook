/**
 * Stage 1: chunk a ParsedChat's messages into `Chunk`s (contracts/pipeline.ts) for the ledger stage.
 * Pure and deterministic -- no model calls -- so it's fully unit-testable.
 *
 * Chunking target: ~6,000-8,000 input tokens per chunk (approximated as text.length/4, no tokenizer
 * dependency), with 20-30 messages of overlap between consecutive chunks so a joke/callback that
 * straddles a chunk boundary isn't lost to either chunk's model call.
 */

import type { Message } from "../../contracts/messages";
import type { Chunk } from "../../contracts/pipeline";

export const CHUNK_TARGET_TOKENS = { min: 6_000, max: 8_000, default: 7_000 } as const;
export const CHUNK_OVERLAP_MESSAGES = { min: 20, max: 30, default: 25 } as const;

/** Fixed per-message overhead (id/timestamp/sender/JSON punctuation) added on top of text tokens. */
const PER_MESSAGE_OVERHEAD_TOKENS = 15;

/** Approximate token count for a string without pulling in a tokenizer dependency. */
export function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function messageTokenCost(message: Message): number {
  return PER_MESSAGE_OVERHEAD_TOKENS + approxTokens(message.text);
}

/** Total approximate input tokens for a full message array -- used by run.ts for the up-front budget check. */
export function estimateTotalTokens(messages: Message[]): number {
  return messages.reduce((sum, m) => sum + messageTokenCost(m), 0);
}

export interface ChunkMessagesOptions {
  /** Target approximate tokens per chunk before starting a new one. Default 7,000 (mid of the 6k-8k band). */
  targetTokens?: number;
  /** Number of trailing messages from the previous chunk to repeat at the start of the next. Default 25. */
  overlapMessages?: number;
}

/**
 * Splits `messages` (assumed already in chronological/index order, as ParsedChat.messages always
 * is) into `Chunk`s. Every message is covered by at least one chunk; consecutive chunks share
 * `overlapMessages` trailing/leading messages (fewer only when there simply aren't that many
 * messages available yet). Deterministic: same input always produces the same chunk boundaries.
 */
export function chunkMessages(messages: Message[], options: ChunkMessagesOptions = {}): Chunk[] {
  const targetTokens = options.targetTokens ?? CHUNK_TARGET_TOKENS.default;
  const overlapMessages = options.overlapMessages ?? CHUNK_OVERLAP_MESSAGES.default;

  if (messages.length === 0) return [];

  const chunks: Chunk[] = [];
  let start = 0;
  let chunkIndex = 0;
  let prevEnd = 0; // exclusive end index of the previous chunk, in `messages` terms

  while (start < messages.length) {
    let tokens = 0;
    let end = start;
    while (end < messages.length) {
      const cost = messageTokenCost(messages[end]);
      // Always include at least one message per chunk, even if it alone exceeds targetTokens.
      if (end > start && tokens + cost > targetTokens) break;
      tokens += cost;
      end++;
    }

    const chunkMsgs = messages.slice(start, end);
    const overlapCount = chunkIndex === 0 ? 0 : Math.max(0, Math.min(prevEnd - start, chunkMsgs.length));
    const overlapMessageIds = chunkMsgs.slice(0, overlapCount).map((m) => m.id);

    chunks.push({
      chunkIndex,
      messageIds: chunkMsgs.map((m) => m.id),
      overlapMessageIds,
    });

    if (end >= messages.length) break;

    prevEnd = end;
    // Move forward by at least 1 message to guarantee termination, but re-include up to
    // `overlapMessages` trailing messages from this chunk at the start of the next one.
    start = Math.max(start + 1, end - overlapMessages);
    chunkIndex++;
  }

  return chunks;
}

/** Resolves a Chunk's `messageIds` back to full `Message` objects, in the same order. */
export function resolveChunkMessages(chunk: Chunk, allMessages: Message[]): Message[] {
  const byId = new Map(allMessages.map((m) => [m.id, m] as const));
  const resolved: Message[] = [];
  for (const id of chunk.messageIds) {
    const m = byId.get(id);
    if (m) resolved.push(m);
  }
  return resolved;
}
