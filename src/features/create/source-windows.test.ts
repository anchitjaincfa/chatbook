import { describe, expect, it } from "vitest";
import { buildSourceWindows } from "./source-windows";
import type { Message } from "../../contracts/messages";
import type { Cluster, Occurrence } from "../../contracts/pipeline";

function makeMessage(index: number): Message {
  return {
    id: `m_${String(index).padStart(5, "0")}`,
    index,
    timestamp: new Date(2024, 0, 1, 0, index).toISOString(),
    sender: index % 2 === 0 ? "Alice" : "Bob",
    text: `message ${index}`,
    attachmentMarkers: [],
    isSystemMessage: false,
  };
}

function makeOccurrence(id: string, evidenceMessageIds: string[]): Occurrence {
  return {
    id,
    chunkIndex: 0,
    motif: "test motif",
    aliases: [],
    category: "running_joke",
    participantIds: ["Alice", "Bob"],
    timestampRange: ["2024-01-01T00:00:00.000Z", "2024-01-01T00:00:00.000Z"],
    neutralSummary: "a summary",
    evidenceMessageIds,
    sensitivity: { tags: [], confidence: 0.1 },
  };
}

const messages = Array.from({ length: 20 }, (_, i) => makeMessage(i));

describe("buildSourceWindows", () => {
  it("builds a window around the earliest and later occurrences' evidence messages", () => {
    const occurrences = [makeOccurrence("o1", ["m_00005"]), makeOccurrence("o2", ["m_00015"])];
    const cluster: Cluster = {
      id: "c1",
      motif: "test motif",
      occurrenceIds: ["o1", "o2"],
      earliestOccurrenceId: "o1",
      laterOccurrenceIds: ["o2"],
    };

    const windows = buildSourceWindows([cluster], occurrences, messages, 2);
    expect(windows).toHaveLength(1);
    // radius 2 around index 5 ("then"): 3,4,5,6,7; around index 15 ("now"): 13,14,15,16,17
    expect(windows[0].thenMessages.map((m) => m.id)).toEqual([
      "m_00003",
      "m_00004",
      "m_00005",
      "m_00006",
      "m_00007",
    ]);
    expect(windows[0].nowMessages.map((m) => m.id)).toEqual([
      "m_00013",
      "m_00014",
      "m_00015",
      "m_00016",
      "m_00017",
    ]);
  });

  it("clamps the window at the start and end of the message array", () => {
    const occurrences = [makeOccurrence("o1", ["m_00000"]), makeOccurrence("o2", ["m_00019"])];
    const cluster: Cluster = {
      id: "c1",
      motif: "m",
      occurrenceIds: ["o1", "o2"],
      earliestOccurrenceId: "o1",
      laterOccurrenceIds: ["o2"],
    };
    const windows = buildSourceWindows([cluster], occurrences, messages, 2);
    expect(windows[0].thenMessages[0].id).toBe("m_00000");
    expect(windows[0].nowMessages[windows[0].nowMessages.length - 1].id).toBe("m_00019");
  });

  it("dedupes overlapping messages within each side and returns them sorted by index", () => {
    const occurrences = [makeOccurrence("o1", ["m_00005", "m_00006"])];
    const cluster: Cluster = {
      id: "c1",
      motif: "m",
      occurrenceIds: ["o1", "o1"],
      earliestOccurrenceId: "o1",
      laterOccurrenceIds: ["o1"],
    };
    const windows = buildSourceWindows([cluster], occurrences, messages, 1);
    for (const side of [windows[0].thenMessages, windows[0].nowMessages]) {
      const ids = side.map((m) => m.id);
      expect(new Set(ids).size).toBe(ids.length);
      const indices = side.map((m) => m.index);
      expect(indices).toEqual([...indices].sort((a, b) => a - b));
    }
  });

  it("drops a cluster whose occurrence ids cannot be resolved", () => {
    const cluster: Cluster = {
      id: "c1",
      motif: "m",
      occurrenceIds: ["missing1", "missing2"],
      earliestOccurrenceId: "missing1",
      laterOccurrenceIds: ["missing2"],
    };
    const windows = buildSourceWindows([cluster], [], messages, 2);
    expect(windows).toEqual([]);
  });

  it("returns one window per cluster with resolvable evidence, preserving clusterId", () => {
    const occurrences = [makeOccurrence("o1", ["m_00001"]), makeOccurrence("o2", ["m_00010"])];
    const clusters: Cluster[] = [
      { id: "c1", motif: "m", occurrenceIds: ["o1"], earliestOccurrenceId: "o1", laterOccurrenceIds: ["o1"] },
      { id: "c2", motif: "m", occurrenceIds: ["o2"], earliestOccurrenceId: "o2", laterOccurrenceIds: ["o2"] },
    ];
    const windows = buildSourceWindows(clusters, occurrences, messages, 1);
    expect(windows.map((w) => w.clusterId)).toEqual(["c1", "c2"]);
  });
});
