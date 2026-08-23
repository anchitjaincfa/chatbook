import { z } from "zod";
import { SensitivityAssessmentSchema } from "./safety";

/**
 * The 5-stage pipeline's intermediate data contracts. These are the shapes that flow between
 * extract -> ledger -> cluster -> verify -> compose, and the shapes /api/map, /api/reduce,
 * /api/verify, /api/compose accept and return (see api.ts). Every stage is re-validated with these
 * Zod schemas even though the model call itself uses structured outputs.
 */

export const ChunkSchema = z.object({
  chunkIndex: z.number().int().nonnegative(),
  messageIds: z.array(z.string()).min(1),
  /** Message IDs shared with the previous chunk so cross-chunk context isn't lost at a boundary. */
  overlapMessageIds: z.array(z.string()).default([]),
});
export type Chunk = z.infer<typeof ChunkSchema>;

export const OCCURRENCE_CATEGORIES = [
  "running_joke",
  "rivalry",
  "nickname",
  "prediction",
  "event",
  "quote_candidate",
] as const;

/**
 * One candidate "moment" extracted from a single chunk. `motif` is a provisional name the reduce
 * stage uses to cluster recurring moments across chunks (e.g. the same nickname appearing in
 * chunk 2 and chunk 40). Never trust `motif` alone for clustering — pair with fuzzy text match.
 */
export const OccurrenceSchema = z.object({
  id: z.string(),
  chunkIndex: z.number().int().nonnegative(),
  motif: z.string().min(1).max(80),
  aliases: z.array(z.string()).default([]),
  category: z.enum(OCCURRENCE_CATEGORIES),
  participantIds: z.array(z.string()),
  timestampRange: z.tuple([z.string(), z.string()]),
  neutralSummary: z.string().min(1).max(300),
  evidenceMessageIds: z.array(z.string()).min(1),
  sensitivity: SensitivityAssessmentSchema,
});
export type Occurrence = z.infer<typeof OccurrenceSchema>;

export const OccurrenceLedgerSchema = z.object({
  occurrences: z.array(OccurrenceSchema),
});
export type OccurrenceLedger = z.infer<typeof OccurrenceLedgerSchema>;

/**
 * A cluster is a claim that >=2 occurrences are the same recurring motif — this is a HYPOTHESIS
 * until the verify stage checks the earliest vs. later occurrences actually reference each other
 * in the source text. `earliestOccurrenceId` defines "origin" as earliest occurrence IN THE
 * SUPPLIED EXPORT, never a real-world claim about when a joke actually started.
 */
export const ClusterSchema = z.object({
  id: z.string(),
  motif: z.string().min(1).max(80),
  occurrenceIds: z.array(z.string()).min(2),
  earliestOccurrenceId: z.string(),
  laterOccurrenceIds: z.array(z.string()).min(1),
});
export type Cluster = z.infer<typeof ClusterSchema>;

export const VerifiedCallbackSchema = z.object({
  clusterId: z.string(),
  verified: z.boolean(),
  reason: z.string().min(1).max(300),
  thenMessageId: z.string(),
  nowMessageIds: z.array(z.string()).min(1),
});
export type VerifiedCallback = z.infer<typeof VerifiedCallbackSchema>;

export const RunBudgetSchema = z.object({
  maxInputTokens: z.number().int().positive().default(150_000),
  maxChunks: z.number().int().positive().default(20),
  maxUsdCents: z.number().int().positive().default(125),
});
export type RunBudget = z.infer<typeof RunBudgetSchema>;

export const DEFAULT_RUN_BUDGET: RunBudget = {
  maxInputTokens: 150_000,
  maxChunks: 20,
  maxUsdCents: 125,
};
