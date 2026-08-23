import { describe, expect, it } from "vitest";
import {
  checkBlockAgainstHardExclude,
  checkBookAgainstHardExclude,
  checkBookAgainstWithheld,
  collectHardExcludedMessageIds,
  extractMessageIdsFromBlock,
  flagUnsupportedClaim,
  guardSuperlativeEvidence,
  partitionOccurrencesByExclusion,
} from "./guards";
import type { Block } from "../../contracts/book-document";
import type { Occurrence } from "../../contracts/pipeline";

function evidence(primaryMessageId: string, messageIds: string[] = [primaryMessageId]) {
  return { primaryMessageId, messageIds };
}

describe("flagUnsupportedClaim", () => {
  it("never flags literal_quote text, even with trigger words", () => {
    const result = flagUnsupportedClaim("I always lose because the league is rigged", "literal_quote");
    expect(result.flagged).toBe(false);
    expect(result.violations).toEqual([]);
  });

  it("flags absolute-frequency language in a source_supported sentence", () => {
    const result = flagUnsupportedClaim("Dev always drafts a running back in round one.", "source_supported");
    expect(result.flagged).toBe(true);
    expect(result.violations).toContain("absolute-frequency");
  });

  it("flags an unearned chronology claim", () => {
    const result = flagUnsupportedClaim("Priya started this rivalry back in 2023.", "source_supported");
    expect(result.flagged).toBe(true);
    expect(result.violations).toContain("chronology-claim");
  });

  it("flags unearned causation", () => {
    const result = flagUnsupportedClaim("Marcus muted the chat because he lost.", "interpretive");
    expect(result.flagged).toBe(true);
    expect(result.violations).toContain("causation-claim");
  });

  it("flags an unearned comparative/superlative claim outside a superlative block", () => {
    const result = flagUnsupportedClaim("This was the best trash talk of the season.", "source_supported");
    expect(result.flagged).toBe(true);
    expect(result.violations).toContain("comparative-claim");
  });

  it("does not flag a clean, hedged summary sentence", () => {
    const result = flagUnsupportedClaim("Three seasons running, Dev's round one pick did not make it to January.", "source_supported");
    expect(result.flagged).toBe(false);
  });

  it("does not flag computed_fact text absent trigger words", () => {
    const result = flagUnsupportedClaim("The Godfather Bowl has been played three times since 2023.", "computed_fact");
    expect(result.flagged).toBe(false);
  });
});

describe("guardSuperlativeEvidence", () => {
  it("passes when evidence cites 2+ distinct primary messages", () => {
    const result = guardSuperlativeEvidence([evidence("m_1"), evidence("m_2")]);
    expect(result.ok).toBe(true);
    expect(result.distinctMessageCount).toBe(2);
  });

  it("fails when evidence entries duplicate the same primary message id", () => {
    const result = guardSuperlativeEvidence([evidence("m_1"), evidence("m_1")]);
    expect(result.ok).toBe(false);
    expect(result.distinctMessageCount).toBe(1);
    expect(result.reason).toMatch(/distinct/i);
  });

  it("fails on a single evidence entry", () => {
    const result = guardSuperlativeEvidence([evidence("m_1")]);
    expect(result.ok).toBe(false);
  });
});

describe("extractMessageIdsFromBlock", () => {
  it("returns [] for a heading block", () => {
    expect(extractMessageIdsFromBlock({ type: "heading", text: "Chapter One" })).toEqual([]);
  });

  it("flattens supportRefs for a narrative block", () => {
    const block: Block = {
      type: "narrative",
      text: "Some summary.",
      supportKind: "source_supported",
      supportRefs: [evidence("m_1", ["m_1", "m_2"]), evidence("m_3")],
    };
    expect(extractMessageIdsFromBlock(block).sort()).toEqual(["m_1", "m_2", "m_3"]);
  });

  it("returns evidence.messageIds for a quote block", () => {
    const block: Block = {
      type: "quote",
      text: "quoted text",
      speakerId: "alice",
      timestamp: "2024-01-01T00:00:00Z",
      evidence: evidence("m_5"),
    };
    expect(extractMessageIdsFromBlock(block)).toEqual(["m_5"]);
  });

  it("combines then + now evidence for a callback block", () => {
    const block: Block = {
      type: "callback",
      title: "Bulletproof",
      then: { quote: "q1", speakerId: "dev", timestamp: "t1", evidence: evidence("m_1") },
      now: [{ quote: "q2", speakerId: "tony", timestamp: "t2", evidence: evidence("m_2") }],
      connectiveText: "connective",
      supportKind: "source_supported",
      verified: true,
    };
    expect(extractMessageIdsFromBlock(block).sort()).toEqual(["m_1", "m_2"]);
  });

  it("flattens evidence for a superlative block", () => {
    const block: Block = {
      type: "superlative",
      title: "Best Trash Talk",
      winnerIds: ["priya"],
      rationale: "rationale text",
      supportKind: "source_supported",
      evidence: [evidence("m_1"), evidence("m_2", ["m_2", "m_3"])],
    };
    expect(extractMessageIdsFromBlock(block).sort()).toEqual(["m_1", "m_2", "m_3"]);
  });
});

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

describe("collectHardExcludedMessageIds", () => {
  it("collects evidence ids only from hard-tier occurrences", () => {
    const occurrences = [
      makeOccurrence({ id: "a", evidenceMessageIds: ["m_1"], sensitivity: { tags: ["credible_threat_or_violence"], confidence: 0.8 } }),
      makeOccurrence({ id: "b", evidenceMessageIds: ["m_2"], sensitivity: { tags: ["grief_or_breakup"], confidence: 0.8 } }),
      makeOccurrence({ id: "c", evidenceMessageIds: ["m_3"], sensitivity: { tags: [], confidence: 0.9 } }),
    ];
    const ids = collectHardExcludedMessageIds(occurrences);
    expect(ids).toEqual(new Set(["m_1"]));
  });
});

describe("checkBlockAgainstHardExclude / checkBookAgainstHardExclude", () => {
  it("flags a block that references a hard-excluded message id", () => {
    const hardIds = new Set(["m_bad"]);
    const block: Block = {
      type: "quote",
      text: "quoted",
      speakerId: "alice",
      timestamp: "t",
      evidence: evidence("m_bad"),
    };
    expect(checkBlockAgainstHardExclude(block, hardIds).ok).toBe(false);
    expect(checkBookAgainstHardExclude([block], hardIds).ok).toBe(false);
  });

  it("passes when no block references a hard-excluded message id", () => {
    const hardIds = new Set(["m_bad"]);
    const block: Block = {
      type: "quote",
      text: "quoted",
      speakerId: "alice",
      timestamp: "t",
      evidence: evidence("m_ok"),
    };
    expect(checkBookAgainstHardExclude([block], hardIds).ok).toBe(true);
  });
});

describe("partitionOccurrencesByExclusion", () => {
  it("splits occurrences into included / withheld / hardExcluded by worst tag tier", () => {
    const included = makeOccurrence({ id: "included", sensitivity: { tags: [], confidence: 0.9 } });
    const withheld = makeOccurrence({ id: "withheld", sensitivity: { tags: ["grief_or_breakup"], confidence: 0.7 } });
    const hard = makeOccurrence({ id: "hard", sensitivity: { tags: ["self_harm_or_suicide"], confidence: 0.9 } });
    const result = partitionOccurrencesByExclusion([included, withheld, hard]);
    expect(result.included.map((o) => o.id)).toEqual(["included"]);
    expect(result.withheld.map((o) => o.id)).toEqual(["withheld"]);
    expect(result.hardExcluded.map((o) => o.id)).toEqual(["hard"]);
  });

  it("treats a mix of default + hard tags on one occurrence as hard (worst tier wins)", () => {
    const mixed = makeOccurrence({ id: "mixed", sensitivity: { tags: ["grief_or_breakup", "credentials_or_doxxing"], confidence: 0.9 } });
    const result = partitionOccurrencesByExclusion([mixed]);
    expect(result.hardExcluded.map((o) => o.id)).toEqual(["mixed"]);
    expect(result.withheld).toEqual([]);
  });
});

describe("checkBookAgainstWithheld", () => {
  it("flags a block that references a withheld occurrence's evidence message id", () => {
    const withheldOcc = makeOccurrence({ id: "withheld", evidenceMessageIds: ["m_sensitive"], sensitivity: { tags: ["health_or_mental_health"], confidence: 0.8 } });
    const block: Block = {
      type: "quote",
      text: "quoted",
      speakerId: "alice",
      timestamp: "t",
      evidence: evidence("m_sensitive"),
    };
    expect(checkBookAgainstWithheld([block], [withheldOcc]).ok).toBe(false);
  });

  it("passes when composed blocks don't touch any withheld occurrence's evidence", () => {
    const withheldOcc = makeOccurrence({ id: "withheld", evidenceMessageIds: ["m_sensitive"], sensitivity: { tags: ["health_or_mental_health"], confidence: 0.8 } });
    const block: Block = {
      type: "quote",
      text: "quoted",
      speakerId: "alice",
      timestamp: "t",
      evidence: evidence("m_fine"),
    };
    expect(checkBookAgainstWithheld([block], [withheldOcc]).ok).toBe(true);
  });
});
