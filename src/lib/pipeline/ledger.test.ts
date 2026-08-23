import { describe, expect, it } from "vitest";
import { filterValidOccurrences } from "./ledger";
import type { Occurrence, OccurrenceLedger } from "../../contracts/pipeline";

function makeOccurrence(overrides: Partial<Occurrence>): Occurrence {
  return {
    id: "occ_1",
    chunkIndex: 0,
    motif: "Test motif",
    aliases: [],
    category: "running_joke",
    participantIds: ["Alice"],
    timestampRange: ["2024-01-01T00:00:00Z", "2024-01-01T00:00:00Z"],
    neutralSummary: "summary",
    evidenceMessageIds: ["m_1"],
    sensitivity: { tags: [], confidence: 0.9 },
    ...overrides,
  };
}

describe("filterValidOccurrences", () => {
  const allowedIds = new Set(["m_1", "m_2", "m_3"]);

  it("keeps an occurrence whose evidence ids are all within the allowed set", () => {
    const ledger: OccurrenceLedger = { occurrences: [makeOccurrence({ evidenceMessageIds: ["m_1", "m_2"] })] };
    const { ledger: filtered, droppedCount } = filterValidOccurrences(ledger, allowedIds, 0);
    expect(filtered.occurrences).toHaveLength(1);
    expect(droppedCount).toBe(0);
  });

  it("drops an occurrence whose chunkIndex doesn't match", () => {
    const ledger: OccurrenceLedger = { occurrences: [makeOccurrence({ chunkIndex: 5 })] };
    const { ledger: filtered, droppedCount } = filterValidOccurrences(ledger, allowedIds, 0);
    expect(filtered.occurrences).toHaveLength(0);
    expect(droppedCount).toBe(1);
  });

  it("drops an occurrence whose every evidence id is outside the allowed set", () => {
    const ledger: OccurrenceLedger = { occurrences: [makeOccurrence({ evidenceMessageIds: ["m_bogus"] })] };
    const { ledger: filtered, droppedCount } = filterValidOccurrences(ledger, allowedIds, 0);
    expect(filtered.occurrences).toHaveLength(0);
    expect(droppedCount).toBe(1);
  });

  it("keeps an occurrence but strips out-of-chunk evidence ids when at least one is valid", () => {
    const ledger: OccurrenceLedger = { occurrences: [makeOccurrence({ evidenceMessageIds: ["m_1", "m_bogus"] })] };
    const { ledger: filtered, droppedCount } = filterValidOccurrences(ledger, allowedIds, 0);
    expect(filtered.occurrences).toHaveLength(1);
    expect(filtered.occurrences[0].evidenceMessageIds).toEqual(["m_1"]);
    expect(droppedCount).toBe(0);
  });

  it("handles an empty ledger", () => {
    const { ledger: filtered, droppedCount } = filterValidOccurrences({ occurrences: [] }, allowedIds, 0);
    expect(filtered.occurrences).toEqual([]);
    expect(droppedCount).toBe(0);
  });
});
