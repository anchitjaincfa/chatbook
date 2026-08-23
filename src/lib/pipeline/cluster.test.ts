import { describe, expect, it } from "vitest";
import { applyMergeGroups, clusterOccurrences, motifSimilarity, normalizeMotifText } from "./cluster";
import type { Occurrence } from "../../contracts/pipeline";

let counter = 0;
function makeOccurrence(overrides: Partial<Occurrence> & { motif: string; timestamp: string }): Occurrence {
  counter++;
  return {
    id: overrides.id ?? `occ_${String(counter).padStart(3, "0")}`,
    chunkIndex: overrides.chunkIndex ?? 0,
    motif: overrides.motif,
    aliases: overrides.aliases ?? [],
    category: overrides.category ?? "running_joke",
    participantIds: overrides.participantIds ?? ["Alice"],
    timestampRange: overrides.timestampRange ?? [overrides.timestamp, overrides.timestamp],
    neutralSummary: overrides.neutralSummary ?? `Summary for ${overrides.motif}`,
    evidenceMessageIds: overrides.evidenceMessageIds ?? [`m_${counter}`],
    sensitivity: overrides.sensitivity ?? { tags: [], confidence: 0.9 },
  };
}

describe("normalizeMotifText", () => {
  it("lowercases, trims, and collapses whitespace", () => {
    expect(normalizeMotifText("  The Godfather Bowl  ")).toBe("the godfather bowl");
  });

  it("strips punctuation", () => {
    expect(normalizeMotifText("Godfather Bowl!!!")).toBe("godfather bowl");
    expect(normalizeMotifText("Kessler's Krew")).toBe("kessler s krew");
  });

  it("collapses repeated internal whitespace", () => {
    expect(normalizeMotifText("Round   1    Curse")).toBe("round 1 curse");
  });
});

describe("motifSimilarity", () => {
  it("scores identical normalized motifs as 1", () => {
    const a = makeOccurrence({ motif: "Godfather Bowl", timestamp: "2024-01-01T00:00:00Z" });
    const b = makeOccurrence({ motif: "godfather bowl", timestamp: "2024-01-02T00:00:00Z" });
    expect(motifSimilarity(a, b)).toBe(1);
  });

  it("scores clearly unrelated motifs low", () => {
    const a = makeOccurrence({ motif: "Godfather Bowl", timestamp: "2024-01-01T00:00:00Z" });
    const b = makeOccurrence({ motif: "Waiver Wire Wizard", timestamp: "2024-01-02T00:00:00Z" });
    expect(motifSimilarity(a, b)).toBeLessThan(0.5);
  });

  it("uses the best match across aliases in either direction", () => {
    const a = makeOccurrence({ motif: "GB Rivalry", aliases: ["Godfather Bowl"], timestamp: "2024-01-01T00:00:00Z" });
    const b = makeOccurrence({ motif: "Godfather Bowl 2", aliases: [], timestamp: "2024-01-02T00:00:00Z" });
    expect(motifSimilarity(a, b)).toBeGreaterThan(0.7);
  });
});

describe("clusterOccurrences", () => {
  it("groups >=2 occurrences of the same motif into one cluster", () => {
    const occs = [
      makeOccurrence({ motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" }),
      makeOccurrence({ motif: "Round 1 Curse", timestamp: "2024-12-01T00:00:00Z" }),
      makeOccurrence({ motif: "Round 1 Curse", timestamp: "2025-11-30T00:00:00Z" }),
    ];
    const clusters = clusterOccurrences(occs);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].occurrenceIds).toHaveLength(3);
    expect(clusters[0].occurrenceIds.sort()).toEqual(occs.map((o) => o.id).sort());
  });

  it("drops singleton groups (fewer than 2 occurrences)", () => {
    const occs = [
      makeOccurrence({ motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" }),
      makeOccurrence({ motif: "Totally Unrelated One-Off", timestamp: "2024-01-01T00:00:00Z" }),
    ];
    const clusters = clusterOccurrences(occs);
    expect(clusters).toHaveLength(0);
  });

  it("picks the earliest-by-timestamp occurrence as earliestOccurrenceId", () => {
    const early = makeOccurrence({ motif: "Godfather Bowl", timestamp: "2023-10-08T00:00:00Z" });
    const mid = makeOccurrence({ motif: "Godfather Bowl", timestamp: "2024-10-13T00:00:00Z" });
    const late = makeOccurrence({ motif: "Godfather Bowl", timestamp: "2025-10-12T00:00:00Z" });
    const clusters = clusterOccurrences([late, mid, early]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].earliestOccurrenceId).toBe(early.id);
    expect(clusters[0].laterOccurrenceIds.sort()).toEqual([mid.id, late.id].sort());
  });

  it("keeps distinct motifs in separate clusters", () => {
    const godfatherA = makeOccurrence({ motif: "Godfather Bowl", timestamp: "2023-10-08T00:00:00Z" });
    const godfatherB = makeOccurrence({ motif: "Godfather Bowl", timestamp: "2024-10-13T00:00:00Z" });
    const wizardA = makeOccurrence({ motif: "Waiver Wire Wizard", timestamp: "2024-01-04T00:00:00Z" });
    const wizardB = makeOccurrence({ motif: "Waiver Wire Wizard", timestamp: "2025-12-28T00:00:00Z" });
    const clusters = clusterOccurrences([godfatherA, godfatherB, wizardA, wizardB]);
    expect(clusters).toHaveLength(2);
    const motifs = clusters.map((c) => c.motif.toLowerCase()).sort();
    expect(motifs).toEqual(["godfather bowl", "waiver wire wizard"]);
  });

  it("is deterministic regardless of input order", () => {
    const occs = [
      makeOccurrence({ motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" }),
      makeOccurrence({ motif: "Round 1 Curse", timestamp: "2024-12-01T00:00:00Z" }),
      makeOccurrence({ motif: "Godfather Bowl", timestamp: "2023-10-08T00:00:00Z" }),
      makeOccurrence({ motif: "Godfather Bowl", timestamp: "2024-10-13T00:00:00Z" }),
    ];
    const shuffled = [occs[2], occs[0], occs[3], occs[1]];
    const a = clusterOccurrences(occs);
    const b = clusterOccurrences(shuffled);
    expect(a).toEqual(b);
  });

  it("respects a custom threshold", () => {
    const a = makeOccurrence({ motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" });
    const b = makeOccurrence({ motif: "The Curse of Round One", timestamp: "2024-12-01T00:00:00Z" });
    // With a very high threshold, loosely-related phrasing should not merge.
    expect(clusterOccurrences([a, b], { threshold: 0.99 })).toHaveLength(0);
  });

  it("returns clusters that pass ClusterSchema validation (occurrenceIds >= 2)", () => {
    const occs = [
      makeOccurrence({ motif: "Godfather Bowl", timestamp: "2023-10-08T00:00:00Z" }),
      makeOccurrence({ motif: "Godfather Bowl", timestamp: "2024-10-13T00:00:00Z" }),
    ];
    const clusters = clusterOccurrences(occs);
    expect(clusters[0].occurrenceIds.length).toBeGreaterThanOrEqual(2);
    expect(clusters[0].laterOccurrenceIds.length).toBeGreaterThanOrEqual(1);
  });
});

describe("applyMergeGroups", () => {
  it("unions two clusters into one when the model suggests a merge", () => {
    const clusters = clusterOccurrences([
      makeOccurrence({ motif: "GB Rivalry", timestamp: "2023-10-08T00:00:00Z" }),
      makeOccurrence({ motif: "GB Rivalry", timestamp: "2024-10-13T00:00:00Z" }),
      makeOccurrence({ motif: "Priya vs Marcus", timestamp: "2025-10-12T00:00:00Z" }),
      makeOccurrence({ motif: "Priya vs Marcus", timestamp: "2025-11-01T00:00:00Z" }),
    ]);
    expect(clusters).toHaveLength(2);
    const merged = applyMergeGroups(clusters, [clusters.map((c) => c.id)]);
    expect(merged).toHaveLength(1);
    expect(merged[0].occurrenceIds).toHaveLength(4);
  });

  it("leaves clusters untouched when no merge groups are given", () => {
    const clusters = clusterOccurrences([
      makeOccurrence({ motif: "GB Rivalry", timestamp: "2023-10-08T00:00:00Z" }),
      makeOccurrence({ motif: "GB Rivalry", timestamp: "2024-10-13T00:00:00Z" }),
    ]);
    const merged = applyMergeGroups(clusters, []);
    expect(merged).toEqual(clusters);
  });

  it("ignores merge groups referencing unknown cluster ids", () => {
    const clusters = clusterOccurrences([
      makeOccurrence({ motif: "GB Rivalry", timestamp: "2023-10-08T00:00:00Z" }),
      makeOccurrence({ motif: "GB Rivalry", timestamp: "2024-10-13T00:00:00Z" }),
    ]);
    const merged = applyMergeGroups(clusters, [["nonexistent-a", "nonexistent-b"]]);
    expect(merged).toEqual(clusters);
  });
});
