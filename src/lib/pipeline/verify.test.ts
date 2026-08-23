import { describe, expect, it } from "vitest";
import { sanitizeVerifiedCallback } from "./verify";
import type { Message } from "../../contracts/messages";
import type { VerifiedCallback } from "../../contracts/pipeline";

function makeMessage(id: string, text: string): Message {
  return { id, index: 0, timestamp: "2024-01-01T00:00:00Z", sender: "Alice", text, attachmentMarkers: [], isSystemMessage: false };
}

describe("sanitizeVerifiedCallback", () => {
  const thenWindow = [makeMessage("m_then_1", "origin message"), makeMessage("m_then_2", "context")];
  const nowWindow = [makeMessage("m_now_1", "callback message"), makeMessage("m_now_2", "more context")];

  it("passes through a candidate whose ids are all within the supplied windows", () => {
    const candidate: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m_then_1", nowMessageIds: ["m_now_1"] };
    const result = sanitizeVerifiedCallback(candidate, thenWindow, nowWindow);
    expect(result).toEqual(candidate);
  });

  it("downgrades to verified:false when thenMessageId is outside the then-window", () => {
    const candidate: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m_outside", nowMessageIds: ["m_now_1"] };
    const result = sanitizeVerifiedCallback(candidate, thenWindow, nowWindow);
    expect(result.verified).toBe(false);
    expect(result.reason).toMatch(/outside/i);
  });

  it("downgrades to verified:false when all nowMessageIds are outside the now-window", () => {
    const candidate: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m_then_1", nowMessageIds: ["m_outside"] };
    const result = sanitizeVerifiedCallback(candidate, thenWindow, nowWindow);
    expect(result.verified).toBe(false);
  });

  it("filters out-of-window nowMessageIds but keeps the valid ones, still downgrading verified", () => {
    const candidate: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m_then_1", nowMessageIds: ["m_now_1", "m_outside"] };
    const result = sanitizeVerifiedCallback(candidate, thenWindow, nowWindow);
    expect(result.verified).toBe(false);
  });

  it("preserves an already-false verification untouched when ids are valid", () => {
    const candidate: VerifiedCallback = { clusterId: "cl1", verified: false, reason: "just coincidental wording", thenMessageId: "m_then_1", nowMessageIds: ["m_now_1"] };
    const result = sanitizeVerifiedCallback(candidate, thenWindow, nowWindow);
    expect(result).toEqual(candidate);
  });
});
