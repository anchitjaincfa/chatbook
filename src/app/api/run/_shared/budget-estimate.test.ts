import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { budgetFromEstimate, estimateUsdCentsForTexts } = await import("./budget-estimate");
const { DEFAULT_RUN_BUDGET } = await import("../../../../contracts/pipeline");

describe("budgetFromEstimate", () => {
  it("scales up a small estimate with a 25% safety margin, never exceeding DEFAULT_RUN_BUDGET", () => {
    const budget = budgetFromEstimate(2, 4_000);
    expect(budget.maxChunks).toBe(Math.ceil(2 * 1.25));
    expect(budget.maxInputTokens).toBe(Math.ceil(4_000 * 1.25));
    expect(budget.maxChunks).toBeLessThanOrEqual(DEFAULT_RUN_BUDGET.maxChunks);
    expect(budget.maxInputTokens).toBeLessThanOrEqual(DEFAULT_RUN_BUDGET.maxInputTokens);
    expect(budget.maxUsdCents).toBeGreaterThanOrEqual(1);
    expect(budget.maxUsdCents).toBeLessThanOrEqual(DEFAULT_RUN_BUDGET.maxUsdCents);
  });

  it("clamps a huge estimate to DEFAULT_RUN_BUDGET exactly", () => {
    const budget = budgetFromEstimate(1_000, 10_000_000);
    expect(budget).toEqual(DEFAULT_RUN_BUDGET);
  });

  it("never returns a zero/negative field for a tiny estimate", () => {
    const budget = budgetFromEstimate(1, 1);
    expect(budget.maxChunks).toBeGreaterThanOrEqual(1);
    expect(budget.maxInputTokens).toBeGreaterThanOrEqual(1);
    expect(budget.maxUsdCents).toBeGreaterThanOrEqual(1);
  });
});

describe("estimateUsdCentsForTexts", () => {
  it("returns the 1-cent floor for empty/short text", () => {
    expect(estimateUsdCentsForTexts([])).toBe(1);
    expect(estimateUsdCentsForTexts(["hi"])).toBe(1);
  });

  it("scales up for a large amount of text", () => {
    const bigText = "x".repeat(40_000); // ~10,000 approxTokens
    expect(estimateUsdCentsForTexts([bigText])).toBeGreaterThan(1);
  });

  it("is monotonic: more text never estimates a lower cost", () => {
    const small = estimateUsdCentsForTexts(["short text"]);
    const large = estimateUsdCentsForTexts(["short text", "x".repeat(20_000)]);
    expect(large).toBeGreaterThanOrEqual(small);
  });
});
