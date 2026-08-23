import { describe, expect, it } from "vitest";
import { digestParsedChat } from "./digest";
import type { ParsedChat } from "../../contracts/messages";

function makeChat(overrides: Partial<ParsedChat> = {}): ParsedChat {
  return {
    source: "whatsapp-txt",
    participants: ["Alice", "Bob"],
    dateRange: ["2024-01-01T00:00:00.000Z", "2024-02-01T00:00:00.000Z"],
    messageCount: 42,
    mediaCount: 3,
    parsingWarnings: [],
    messages: [],
    ...overrides,
  };
}

describe("digestParsedChat", () => {
  it("is deterministic for the same chat", () => {
    const chat = makeChat();
    expect(digestParsedChat(chat)).toBe(digestParsedChat(chat));
  });

  it("changes when the message count changes", () => {
    const a = digestParsedChat(makeChat({ messageCount: 42 }));
    const b = digestParsedChat(makeChat({ messageCount: 43 }));
    expect(a).not.toBe(b);
  });

  it("changes when participants change", () => {
    const a = digestParsedChat(makeChat({ participants: ["Alice", "Bob"] }));
    const b = digestParsedChat(makeChat({ participants: ["Alice", "Carol"] }));
    expect(a).not.toBe(b);
  });

  it("returns an 8-character lowercase hex string", () => {
    expect(digestParsedChat(makeChat())).toMatch(/^[0-9a-f]{8}$/);
  });
});
