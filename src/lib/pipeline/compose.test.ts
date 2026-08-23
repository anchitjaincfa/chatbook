import { describe, expect, it } from "vitest";
import { buildStorylines, planSpreads, planSuperlatives, slugifyPersonId } from "./compose";
import type { Cluster, Occurrence, VerifiedCallback } from "../../contracts/pipeline";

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

describe("slugifyPersonId", () => {
  it("lowercases and hyphenates", () => {
    expect(slugifyPersonId("Marcus")).toBe("marcus");
    expect(slugifyPersonId("Kessler's Krew")).toBe("kessler-s-krew");
  });

  it("falls back to 'unknown' for a name with no alphanumerics", () => {
    expect(slugifyPersonId("!!!")).toBe("unknown");
  });
});

describe("buildStorylines", () => {
  it("turns a verified cluster (with all members included) into a callback storyline", () => {
    const then = makeOccurrence({ id: "o1", motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" });
    const now = makeOccurrence({ id: "o2", motif: "Round 1 Curse", timestamp: "2024-12-01T00:00:00Z" });
    const cluster: Cluster = { id: "cl1", motif: "Round 1 Curse", occurrenceIds: ["o1", "o2"], earliestOccurrenceId: "o1", laterOccurrenceIds: ["o2"] };
    const verified: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m1", nowMessageIds: ["m2"] };

    const storylines = buildStorylines([then, now], [cluster], [verified]);
    expect(storylines).toHaveLength(1);
    expect(storylines[0].kind).toBe("callback");
  });

  it("does not build a callback storyline for an unverified cluster (falls back to moments)", () => {
    const then = makeOccurrence({ id: "o1", motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" });
    const now = makeOccurrence({ id: "o2", motif: "Round 1 Curse", timestamp: "2024-12-01T00:00:00Z" });
    const cluster: Cluster = { id: "cl1", motif: "Round 1 Curse", occurrenceIds: ["o1", "o2"], earliestOccurrenceId: "o1", laterOccurrenceIds: ["o2"] };
    const notVerified: VerifiedCallback = { clusterId: "cl1", verified: false, reason: "coincidental wording", thenMessageId: "m1", nowMessageIds: ["m2"] };

    const storylines = buildStorylines([then, now], [cluster], [notVerified]);
    expect(storylines.every((s) => s.kind === "moment")).toBe(true);
    expect(storylines).toHaveLength(2);
  });

  it("skips a callback storyline when a cluster member is excluded (not in includedOccurrences)", () => {
    const then = makeOccurrence({ id: "o1", motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" });
    // "o2" deliberately NOT included below, simulating it being withheld/hard-excluded.
    const cluster: Cluster = { id: "cl1", motif: "Round 1 Curse", occurrenceIds: ["o1", "o2"], earliestOccurrenceId: "o1", laterOccurrenceIds: ["o2"] };
    const verified: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m1", nowMessageIds: ["m2"] };

    const storylines = buildStorylines([then], [cluster], [verified]);
    expect(storylines).toHaveLength(1);
    expect(storylines[0].kind).toBe("moment");
    expect(storylines[0].id).toBe("o1");
  });

  it("ranks callback storylines before moment storylines", () => {
    const then = makeOccurrence({ id: "o1", motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" });
    const now = makeOccurrence({ id: "o2", motif: "Round 1 Curse", timestamp: "2024-12-01T00:00:00Z" });
    const solo = makeOccurrence({ id: "o3", motif: "Waiver Wire Wizard", timestamp: "2024-01-04T00:00:00Z", evidenceMessageIds: ["m3", "m4", "m5"] });
    const cluster: Cluster = { id: "cl1", motif: "Round 1 Curse", occurrenceIds: ["o1", "o2"], earliestOccurrenceId: "o1", laterOccurrenceIds: ["o2"] };
    const verified: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m1", nowMessageIds: ["m2"] };

    const storylines = buildStorylines([then, now, solo], [cluster], [verified]);
    expect(storylines[0].kind).toBe("callback");
  });

  it("is deterministic across repeated calls", () => {
    const then = makeOccurrence({ id: "o1", motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" });
    const now = makeOccurrence({ id: "o2", motif: "Round 1 Curse", timestamp: "2024-12-01T00:00:00Z" });
    const solo = makeOccurrence({ id: "o3", motif: "Waiver Wire Wizard", timestamp: "2024-01-04T00:00:00Z" });
    const cluster: Cluster = { id: "cl1", motif: "Round 1 Curse", occurrenceIds: ["o1", "o2"], earliestOccurrenceId: "o1", laterOccurrenceIds: ["o2"] };
    const verified: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m1", nowMessageIds: ["m2"] };

    const a = buildStorylines([then, now, solo], [cluster], [verified]);
    const b = buildStorylines([solo, then, now], [cluster], [verified]);
    expect(a.map((s) => s.id)).toEqual(b.map((s) => s.id));
  });
});

describe("planSpreads", () => {
  function moments(n: number): Occurrence[] {
    return Array.from({ length: n }, (_, i) =>
      makeOccurrence({ id: `moment_${i}`, motif: `Motif ${i}`, timestamp: `2024-0${(i % 9) + 1}-01T00:00:00Z` })
    );
  }

  it("throws for zero storylines", () => {
    expect(() => planSpreads([])).toThrow();
  });

  it("always produces exactly 12 spread plans", () => {
    const occs = moments(6);
    const storylines = buildStorylines(occs, [], []);
    expect(planSpreads(storylines)).toHaveLength(12);
  });

  it("produces exactly 12 spreads even with a single storyline (content is cycled/reused)", () => {
    const occs = moments(1);
    const storylines = buildStorylines(occs, [], []);
    const plans = planSpreads(storylines);
    expect(plans).toHaveLength(12);
    for (const p of plans) {
      expect(p.template).toBeTruthy();
    }
  });

  it("starts every chapter with a chapter-opener spread", () => {
    const occs = moments(6);
    const storylines = buildStorylines(occs, [], []);
    const plans = planSpreads(storylines);
    const chapterKeys = Array.from(new Set(plans.map((p) => p.chapterKey)));
    for (const key of chapterKeys) {
      const first = plans.find((p) => p.chapterKey === key);
      expect(first?.template).toBe("chapter-opener");
    }
  });

  it("ends the book with a superlatives spread", () => {
    const occs = moments(6);
    const storylines = buildStorylines(occs, [], []);
    const plans = planSpreads(storylines);
    expect(plans[plans.length - 1].template).toBe("superlatives");
    // only the final spread should be "superlatives"
    expect(plans.slice(0, -1).every((p) => p.template !== "superlatives")).toBe(true);
  });

  it("prefers then-now templates when verified callback storylines are available", () => {
    const then = makeOccurrence({ id: "o1", motif: "Round 1 Curse", timestamp: "2023-12-15T00:00:00Z" });
    const now = makeOccurrence({ id: "o2", motif: "Round 1 Curse", timestamp: "2024-12-01T00:00:00Z" });
    const cluster: Cluster = { id: "cl1", motif: "Round 1 Curse", occurrenceIds: ["o1", "o2"], earliestOccurrenceId: "o1", laterOccurrenceIds: ["o2"] };
    const verified: VerifiedCallback = { clusterId: "cl1", verified: true, reason: "genuine callback", thenMessageId: "m1", nowMessageIds: ["m2"] };
    const storylines = buildStorylines([then, now, ...moments(4)], [cluster], [verified]);
    const plans = planSpreads(storylines);
    expect(plans.some((p) => p.template === "then-now")).toBe(true);
  });

  it("uses only valid spread ids, sequential sp-01..sp-12", () => {
    const occs = moments(6);
    const storylines = buildStorylines(occs, [], []);
    const plans = planSpreads(storylines);
    expect(plans.map((p) => p.id)).toEqual(Array.from({ length: 12 }, (_, i) => `sp-${String(i + 1).padStart(2, "0")}`));
  });
});

describe("planSuperlatives", () => {
  it("groups occurrences by category+lead participant with >=2 distinct evidence messages", () => {
    const a = makeOccurrence({ id: "a", motif: "Waiver Wire Wizard", category: "running_joke", participantIds: ["Sam"], timestamp: "2024-01-04T00:00:00Z", evidenceMessageIds: ["m_a"] });
    const b = makeOccurrence({ id: "b", motif: "Waiver Wire Wizard", category: "running_joke", participantIds: ["Sam"], timestamp: "2025-12-28T00:00:00Z", evidenceMessageIds: ["m_b"] });
    const storylines = buildStorylines([a, b], [], []);
    const plans = planSuperlatives(storylines);
    expect(plans.length).toBeGreaterThan(0);
    expect(plans[0].evidence.length).toBeGreaterThanOrEqual(2);
    const distinctPrimary = new Set(plans[0].evidence.map((e) => e.primaryMessageId));
    expect(distinctPrimary.size).toBeGreaterThanOrEqual(2);
  });

  it("falls back to top-2-richest occurrences when no group has >=2 distinct evidence messages", () => {
    const a = makeOccurrence({ id: "a", motif: "One-off A", category: "event", participantIds: ["Alice"], timestamp: "2024-01-01T00:00:00Z", evidenceMessageIds: ["m_a"] });
    const b = makeOccurrence({ id: "b", motif: "One-off B", category: "event", participantIds: ["Bob"], timestamp: "2024-02-01T00:00:00Z", evidenceMessageIds: ["m_b"] });
    const storylines = buildStorylines([a, b], [], []);
    const plans = planSuperlatives(storylines);
    expect(plans.length).toBeGreaterThan(0);
    const distinctPrimary = new Set(plans[0].evidence.map((e) => e.primaryMessageId));
    expect(distinctPrimary.size).toBeGreaterThanOrEqual(2);
  });

  it("returns an empty array when there's only one occurrence total", () => {
    const a = makeOccurrence({ id: "a", motif: "Solo", timestamp: "2024-01-01T00:00:00Z" });
    const storylines = buildStorylines([a], [], []);
    expect(planSuperlatives(storylines)).toEqual([]);
  });
});
