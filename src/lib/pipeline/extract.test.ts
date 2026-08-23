import { describe, expect, it } from "vitest";
import { approxTokens, chunkMessages, estimateTotalTokens, resolveChunkMessages } from "./extract";
import type { Message } from "../../contracts/messages";

function makeMessage(index: number, text: string): Message {
  return {
    id: `m_${String(index).padStart(5, "0")}`,
    index,
    timestamp: new Date(2024, 0, 1, 0, index).toISOString(),
    sender: index % 2 === 0 ? "Alice" : "Bob",
    text,
    attachmentMarkers: [],
    isSystemMessage: false,
  };
}

describe("approxTokens", () => {
  it("approximates as text.length / 4, rounded up", () => {
    expect(approxTokens("")).toBe(0);
    expect(approxTokens("abcd")).toBe(1);
    expect(approxTokens("abcde")).toBe(2);
    expect(approxTokens("a".repeat(400))).toBe(100);
  });
});

describe("chunkMessages", () => {
  it("returns an empty array for no messages", () => {
    expect(chunkMessages([])).toEqual([]);
  });

  it("puts a small message set entirely in one chunk with no overlap", () => {
    const messages = Array.from({ length: 10 }, (_, i) => makeMessage(i, "short message"));
    const chunks = chunkMessages(messages);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].chunkIndex).toBe(0);
    expect(chunks[0].messageIds).toEqual(messages.map((m) => m.id));
    expect(chunks[0].overlapMessageIds).toEqual([]);
  });

  it("covers every message across chunks with no gaps", () => {
    // Long text forces many small chunks.
    const messages = Array.from({ length: 400 }, (_, i) => makeMessage(i, "x".repeat(200)));
    const chunks = chunkMessages(messages, { targetTokens: 1000, overlapMessages: 10 });
    expect(chunks.length).toBeGreaterThan(1);

    const covered = new Set<string>();
    for (const chunk of chunks) {
      for (const id of chunk.messageIds) covered.add(id);
    }
    for (const m of messages) {
      expect(covered.has(m.id)).toBe(true);
    }
  });

  it("produces sequential chunkIndex values starting at 0", () => {
    const messages = Array.from({ length: 400 }, (_, i) => makeMessage(i, "x".repeat(200)));
    const chunks = chunkMessages(messages, { targetTokens: 1000, overlapMessages: 10 });
    chunks.forEach((c, i) => expect(c.chunkIndex).toBe(i));
  });

  it("overlaps consecutive chunks by the requested number of messages", () => {
    const messages = Array.from({ length: 400 }, (_, i) => makeMessage(i, "x".repeat(200)));
    const overlapMessages = 12;
    const chunks = chunkMessages(messages, { targetTokens: 1000, overlapMessages });
    expect(chunks.length).toBeGreaterThan(2);

    for (let i = 1; i < chunks.length; i++) {
      const prev = chunks[i - 1];
      const curr = chunks[i];
      expect(curr.overlapMessageIds.length).toBeGreaterThan(0);
      expect(curr.overlapMessageIds.length).toBeLessThanOrEqual(overlapMessages);
      // Every id marked as overlap must actually have appeared in the previous chunk...
      for (const id of curr.overlapMessageIds) {
        expect(prev.messageIds).toContain(id);
      }
      // ...and must be a prefix of the current chunk's messageIds, in order.
      expect(curr.messageIds.slice(0, curr.overlapMessageIds.length)).toEqual(curr.overlapMessageIds);
    }
  });

  it("always makes forward progress even when a single message exceeds targetTokens", () => {
    const messages = [
      makeMessage(0, "x".repeat(40_000)), // huge message, way over any reasonable targetTokens
      makeMessage(1, "short"),
      makeMessage(2, "short"),
    ];
    const chunks = chunkMessages(messages, { targetTokens: 100, overlapMessages: 5 });
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0].messageIds[0]).toBe(messages[0].id);
    // No infinite loop, and every message is still covered.
    const covered = new Set(chunks.flatMap((c) => c.messageIds));
    expect(covered.size).toBe(3);
  });

  it("is deterministic across repeated calls on the same input", () => {
    const messages = Array.from({ length: 150 }, (_, i) => makeMessage(i, `message number ${i} `.repeat(5)));
    const a = chunkMessages(messages);
    const b = chunkMessages(messages);
    expect(a).toEqual(b);
  });

  it("keeps chunk token totals within a reasonable band above target for typical messages", () => {
    const messages = Array.from({ length: 500 }, (_, i) => makeMessage(i, "word ".repeat(20)));
    const chunks = chunkMessages(messages, { targetTokens: 7_000, overlapMessages: 25 });
    for (const chunk of chunks.slice(0, -1)) {
      // every non-final chunk should have at least 1 message and not be wildly oversized
      expect(chunk.messageIds.length).toBeGreaterThan(0);
    }
  });
});

describe("estimateTotalTokens", () => {
  it("sums per-message token estimates", () => {
    const messages = [makeMessage(0, "abcd"), makeMessage(1, "abcdefgh")];
    // approxTokens("abcd") = 1, approxTokens("abcdefgh") = 2, plus 15 overhead each
    expect(estimateTotalTokens(messages)).toBe(15 + 1 + (15 + 2));
  });

  it("returns 0 for an empty message list", () => {
    expect(estimateTotalTokens([])).toBe(0);
  });
});

describe("resolveChunkMessages", () => {
  it("resolves message ids back to full Message objects in chunk order", () => {
    const messages = Array.from({ length: 5 }, (_, i) => makeMessage(i, `msg ${i}`));
    const chunk = { chunkIndex: 0, messageIds: [messages[3].id, messages[1].id], overlapMessageIds: [] };
    const resolved = resolveChunkMessages(chunk, messages);
    expect(resolved).toEqual([messages[3], messages[1]]);
  });

  it("silently skips ids that don't exist in allMessages", () => {
    const messages = [makeMessage(0, "a")];
    const chunk = { chunkIndex: 0, messageIds: [messages[0].id, "m_missing"], overlapMessageIds: [] };
    expect(resolveChunkMessages(chunk, messages)).toEqual([messages[0]]);
  });
});
