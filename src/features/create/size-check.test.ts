import { describe, expect, it } from "vitest";
import { estimateRun, isWithinBudget } from "./size-check";
import type { Message, ParsedChat } from "../../contracts/messages";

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

function makeChat(messages: Message[]): ParsedChat {
  return {
    source: "whatsapp-txt",
    participants: ["Alice", "Bob"],
    dateRange: [messages[0]?.timestamp ?? "", messages[messages.length - 1]?.timestamp ?? ""],
    messageCount: messages.length,
    mediaCount: 0,
    parsingWarnings: [],
    messages,
  };
}

describe("estimateRun", () => {
  it("produces at least one chunk and a nonnegative token estimate for a small chat", () => {
    const messages = Array.from({ length: 20 }, (_, i) => makeMessage(i, "hello there"));
    const estimate = estimateRun(makeChat(messages));
    expect(estimate.estimatedChunks).toBeGreaterThanOrEqual(1);
    expect(estimate.estimatedInputTokens).toBeGreaterThan(0);
  });

  it("returns zero chunks and zero tokens for an empty chat", () => {
    const estimate = estimateRun(makeChat([]));
    expect(estimate.estimatedChunks).toBe(0);
    expect(estimate.estimatedInputTokens).toBe(0);
  });
});

describe("isWithinBudget", () => {
  const budget = { maxInputTokens: 1000, maxChunks: 5, maxUsdCents: 100 };

  it("is true when both chunks and tokens are under budget", () => {
    expect(isWithinBudget({ estimatedChunks: 3, estimatedInputTokens: 500 }, budget)).toBe(true);
  });

  it("is true exactly at the budget boundary", () => {
    expect(isWithinBudget({ estimatedChunks: 5, estimatedInputTokens: 1000 }, budget)).toBe(true);
  });

  it("is false when tokens exceed budget even if chunks are fine", () => {
    expect(isWithinBudget({ estimatedChunks: 1, estimatedInputTokens: 1001 }, budget)).toBe(false);
  });

  it("is false when chunks exceed budget even if tokens are fine", () => {
    expect(isWithinBudget({ estimatedChunks: 6, estimatedInputTokens: 10 }, budget)).toBe(false);
  });

  it("defaults to DEFAULT_RUN_BUDGET when no budget is passed", () => {
    expect(isWithinBudget({ estimatedChunks: 1, estimatedInputTokens: 10 })).toBe(true);
    expect(isWithinBudget({ estimatedChunks: 1000, estimatedInputTokens: 10 })).toBe(false);
  });
});
