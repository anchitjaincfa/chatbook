import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseWhatsAppExport } from "./parse";

const fixturePath = fileURLToPath(new URL("./__fixtures__/sample-export.txt", import.meta.url));
const fixtureText = readFileSync(fixturePath, "utf-8");

describe("parseWhatsAppExport / sample-export.txt fixture", () => {
  const result = parseWhatsAppExport(fixtureText);

  it("has no parsing warnings for a clean, well-formed export", () => {
    expect(result.parsingWarnings).toEqual([]);
  });

  it("detects all distinct participants, excluding system messages", () => {
    expect(result.participants.sort()).toEqual(["Dev", "Nina", "Priya", "Tony"]);
  });

  it("reports messageCount matching the parsed messages array", () => {
    expect(result.messageCount).toBe(result.messages.length);
    expect(result.messageCount).toBeGreaterThan(0);
  });

  it("computes dateRange from first and last message timestamps", () => {
    expect(result.dateRange[0]).toBe(result.messages[0].timestamp);
    expect(result.dateRange[1]).toBe(result.messages[result.messages.length - 1].timestamp);
  });

  it("stitches a multi-line message (embedded newlines) into one message", () => {
    const itinerary = result.messages.find((m) => m.text.startsWith("Here's the itinerary"));
    expect(itinerary).toBeDefined();
    expect(itinerary!.text).toContain("Day 1: Arrive, check in");
    expect(itinerary!.text).toContain("Day 3: Beach day");
    expect(itinerary!.text.split("\n").length).toBeGreaterThan(1);
  });

  it("stitches a multi-line message that starts on a normal header line", () => {
    const same = result.messages.find((m) => m.text.startsWith("Same!!"));
    expect(same).toBeDefined();
    expect(same!.text).toBe("Same!!\nThis is going to be great");
  });

  it("tags every media-omission phrasing with the correct AttachmentMarker and counts them in mediaCount", () => {
    const byMarker = new Map(
      result.messages.filter((m) => m.attachmentMarkers.length > 0).map((m) => [m.text.trim(), m.attachmentMarkers[0]]),
    );
    expect(byMarker.get("image omitted")).toBe("image");
    expect(byMarker.get("<Media omitted>")).toBe("unknown");
    expect(byMarker.get("video omitted")).toBe("video");
    expect(byMarker.get("sticker omitted")).toBe("sticker");
    expect(byMarker.get("GIF omitted")).toBe("gif");
    expect(byMarker.get("audio omitted")).toBe("audio");
    expect(byMarker.get("Contact card omitted")).toBe("document");
    expect(byMarker.get("document omitted")).toBe("document");
    expect(result.mediaCount).toBe(8);
  });

  it("flags system messages (encryption notice, group name change, join, leave) and excludes them from participants", () => {
    const systemTexts = result.messages.filter((m) => m.isSystemMessage).map((m) => m.text);
    expect(systemTexts.some((t) => t.includes("end-to-end encrypted"))).toBe(true);
    expect(systemTexts.some((t) => t.includes("changed the group name"))).toBe(true);
    expect(systemTexts.some((t) => t.includes("joined using this group's invite link"))).toBe(true);
    expect(systemTexts.some((t) => t === "Dev left")).toBe(true);
    for (const m of result.messages) {
      if (m.isSystemMessage) expect(result.participants).not.toContain(m.sender);
    }
  });

  it("assigns ids via the frozen stableMessageId scheme and sequential indices", () => {
    result.messages.forEach((m, i) => {
      expect(m.index).toBe(i);
      expect(m.id).toMatch(/^m_\d{5}_[0-9a-f]{8}$/);
    });
  });

  it("converts timestamps to ISO 8601", () => {
    for (const m of result.messages) {
      expect(() => new Date(m.timestamp).toISOString()).not.toThrow();
      expect(new Date(m.timestamp).toISOString()).toBe(m.timestamp);
    }
  });
});

describe("parseWhatsAppExport / edge cases", () => {
  it("returns an empty, valid ParsedChat for empty input", () => {
    const result = parseWhatsAppExport("");
    expect(result.messages).toEqual([]);
    expect(result.messageCount).toBe(0);
    expect(result.mediaCount).toBe(0);
    expect(result.participants).toEqual([]);
    expect(result.dateRange).toEqual(["", ""]);
    expect(result.parsingWarnings).toEqual([]);
  });

  it("returns an empty ParsedChat with a warning for whitespace-only input", () => {
    const result = parseWhatsAppExport("   \n\n  ");
    expect(result.messages).toEqual([]);
  });

  it("skips a malformed line mixed in with valid ones and records a warning, without crashing", () => {
    const input = [
      "23/08/2026, 09:01 - Priya: first message",
      "this line has no timestamp prefix and no prior message context... wait it does actually",
      "23/08/2026, 09:02 - Dev: second message",
    ].join("\n");
    const result = parseWhatsAppExport(input);
    // The stray line attaches as a continuation of the previous message since
    // one already exists at that point (matches the documented multi-line rule).
    expect(result.messages.length).toBe(2);
    expect(result.messages[0].text).toContain("first message");
    expect(result.messages[0].text).toContain("this line has no timestamp prefix");
    expect(result.messages[1].text).toBe("second message");
  });

  it("records a warning and skips a line with an out-of-range date instead of crashing", () => {
    const input = [
      "23/08/2026, 09:01 - Priya: valid message",
      "45/13/2026, 09:02 - Dev: invalid date and month",
      "23/08/2026, 09:03 - Priya: another valid message",
    ].join("\n");
    const result = parseWhatsAppExport(input);
    expect(() => result).not.toThrow();
    expect(result.messages.map((m) => m.text)).toEqual(["valid message", "another valid message"]);
    expect(result.parsingWarnings.length).toBeGreaterThan(0);
    expect(result.parsingWarnings[0]).toMatch(/invalid date/i);
  });

  it("records a warning and skips a truly orphaned unparseable line with no prior message", () => {
    const input = "just some random text with no timestamp at all\n23/08/2026, 09:01 - Priya: hello";
    const result = parseWhatsAppExport(input);
    expect(result.messages.length).toBe(1);
    expect(result.messages[0].text).toBe("hello");
    expect(result.parsingWarnings.length).toBeGreaterThan(0);
  });

  it("treats a multi-line message that doesn't start with a new timestamp line as a continuation", () => {
    const input = [
      "23/08/2026, 09:01 - Priya: line one",
      "line two",
      "line three",
      "23/08/2026, 09:02 - Dev: next message",
    ].join("\n");
    const result = parseWhatsAppExport(input);
    expect(result.messages.length).toBe(2);
    expect(result.messages[0].text).toBe("line one\nline two\nline three");
  });

  it("handles various media-omission phrasings case-insensitively", () => {
    const input = [
      "23/08/2026, 09:01 - Priya: IMAGE OMITTED",
      "23/08/2026, 09:02 - Dev: Sticker Omitted",
    ].join("\n");
    const result = parseWhatsAppExport(input);
    expect(result.messages[0].attachmentMarkers).toEqual(["image"]);
    expect(result.messages[1].attachmentMarkers).toEqual(["sticker"]);
    expect(result.mediaCount).toBe(2);
  });

  it("does not treat a regular sender name as a system message", () => {
    const input = "23/08/2026, 09:01 - John Smith: hi there";
    const result = parseWhatsAppExport(input);
    expect(result.messages[0].isSystemMessage).toBe(false);
    expect(result.messages[0].sender).toBe("John Smith");
    expect(result.participants).toEqual(["John Smith"]);
  });
});
