import { z } from "zod";

/**
 * Single fixed print preset for this pass: 12 spreads = 24 interior pages, an 8x8in square
 * hardcover-shaped layout. 24 pages is Lulu's real hardcover interior-page minimum — a smaller
 * page count is not a valid hardcover SKU, so this is not configurable per book in the MVP.
 */
export const PRINT_PRESET = {
  id: "hardcover-8x8-24pg-v1",
  pageWidthPt: 576, // 8in * 72pt
  pageHeightPt: 576,
  bleedPt: 9, // 0.125in
  safetyPt: 18, // 0.25in
  gutterPt: 27, // 0.375in
  interiorPageCount: 24,
  spreadCount: 12,
} as const;

export const PrintPresetSchema = z.object({
  id: z.literal(PRINT_PRESET.id),
  pageWidthPt: z.number(),
  pageHeightPt: z.number(),
  bleedPt: z.number(),
  safetyPt: z.number(),
  gutterPt: z.number(),
  interiorPageCount: z.literal(PRINT_PRESET.interiorPageCount),
  spreadCount: z.literal(PRINT_PRESET.spreadCount),
});
export type PrintPreset = z.infer<typeof PrintPresetSchema>;

export const EvidenceRefSchema = z.object({
  primaryMessageId: z.string(),
  messageIds: z.array(z.string()).min(1),
});
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;

/**
 * Every generated sentence is classified so the verify stage can suppress unsupported claims:
 * - literal_quote: exact text from one message, unedited beyond marked omissions
 * - computed_fact: deterministically derived (a date, an interval, a count) — not model opinion
 * - source_supported: paraphrase/summary backed by specific evidence messages
 * - interpretive: editorial framing (e.g. a chapter intro) — allowed, but never carries new facts
 */
export const TextSupportKindSchema = z.enum([
  "literal_quote",
  "computed_fact",
  "source_supported",
  "interpretive",
]);
export type TextSupportKind = z.infer<typeof TextSupportKindSchema>;

const MAX = {
  heading: 60,
  narrative: 420,
  quoteText: 300,
  callbackConnective: 260,
  superlativeTitle: 50,
  superlativeRationale: 240,
} as const;
export const BLOCK_TEXT_LIMITS = MAX;

export const HeadingBlockSchema = z.object({
  type: z.literal("heading"),
  text: z.string().min(1).max(MAX.heading),
});

export const NarrativeBlockSchema = z.object({
  type: z.literal("narrative"),
  text: z.string().min(1).max(MAX.narrative),
  supportKind: TextSupportKindSchema,
  supportRefs: z.array(EvidenceRefSchema).min(1),
});

export const QuoteBlockSchema = z.object({
  type: z.literal("quote"),
  text: z.string().min(1).max(MAX.quoteText),
  speakerId: z.string(),
  timestamp: z.string(),
  evidence: EvidenceRefSchema,
});

export const CallbackMomentSchema = z.object({
  quote: z.string().min(1).max(MAX.quoteText),
  speakerId: z.string(),
  timestamp: z.string(),
  evidence: EvidenceRefSchema,
});
export type CallbackMoment = z.infer<typeof CallbackMomentSchema>;

/**
 * Only clusters that survived the pipeline's retrieve-and-verify stage may become a callback
 * block — `verified` is a literal `true` so an unverified callback cannot type-check into a book.
 */
export const CallbackBlockSchema = z.object({
  type: z.literal("callback"),
  title: z.string().min(1).max(MAX.superlativeTitle),
  then: CallbackMomentSchema,
  now: z.array(CallbackMomentSchema).min(1),
  connectiveText: z.string().min(1).max(MAX.callbackConnective),
  supportKind: TextSupportKindSchema,
  verified: z.literal(true),
});

/** Superlative guardrail: at least two independent supporting examples, enforced at the schema level. */
export const SuperlativeBlockSchema = z.object({
  type: z.literal("superlative"),
  title: z.string().min(1).max(MAX.superlativeTitle),
  winnerIds: z.array(z.string()).min(1),
  rationale: z.string().min(1).max(MAX.superlativeRationale),
  supportKind: TextSupportKindSchema,
  evidence: z.array(EvidenceRefSchema).min(2),
});

export const BlockSchema = z.discriminatedUnion("type", [
  HeadingBlockSchema,
  NarrativeBlockSchema,
  QuoteBlockSchema,
  CallbackBlockSchema,
  SuperlativeBlockSchema,
]);
export type Block = z.infer<typeof BlockSchema>;

export const PageSchema = z.object({
  side: z.enum(["left", "right"]),
  blocks: z.array(BlockSchema).min(1),
});
export type Page = z.infer<typeof PageSchema>;

export const SPREAD_TEMPLATES = [
  "chapter-opener",
  "moment",
  "quote-grid",
  "then-now",
  "superlatives",
] as const;
export const SpreadTemplateSchema = z.enum(SPREAD_TEMPLATES);
export type SpreadTemplate = z.infer<typeof SpreadTemplateSchema>;

export const SpreadSchema = z.object({
  id: z.string(),
  chapterId: z.string().optional(),
  template: SpreadTemplateSchema,
  pages: z.tuple([PageSchema, PageSchema]),
});
export type Spread = z.infer<typeof SpreadSchema>;

export const ChapterSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(MAX.heading),
  spreadIds: z.array(z.string()),
});
export type Chapter = z.infer<typeof ChapterSchema>;

export const PersonSchema = z.object({ id: z.string(), displayName: z.string() });
export type Person = z.infer<typeof PersonSchema>;

export const BookDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  source: z.object({
    digest: z.string(),
    messageCount: z.number().int().nonnegative(),
    dateRange: z.tuple([z.string(), z.string()]),
  }),
  metadata: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    locale: z.string().default("en-US"),
  }),
  printPreset: PrintPresetSchema,
  people: z.array(PersonSchema),
  chapters: z.array(ChapterSchema),
  spreads: z.array(SpreadSchema).length(PRINT_PRESET.spreadCount),
});
export type BookDocument = z.infer<typeof BookDocumentSchema>;

/**
 * Curator approval state — deliberately NOT part of BookDocument. Approval is session/curator
 * state, keyed by `${spreadId}:${side}`; editing a page must clear its entry (or set approved:false)
 * before it can be re-approved.
 */
export const PageApprovalSchema = z.object({
  approved: z.boolean(),
  approvedAt: z.string().optional(),
  editedByUser: z.boolean().default(false),
});
export type PageApproval = z.infer<typeof PageApprovalSchema>;
export const BookApprovalStateSchema = z.record(z.string(), PageApprovalSchema);
export type BookApprovalState = z.infer<typeof BookApprovalStateSchema>;

export function pageApprovalKey(spreadId: string, side: "left" | "right"): string {
  return `${spreadId}:${side}`;
}

export function isBookFullyApproved(book: BookDocument, approvals: BookApprovalState): boolean {
  for (const spread of book.spreads) {
    for (const page of spread.pages) {
      const key = pageApprovalKey(spread.id, page.side);
      if (!approvals[key]?.approved) return false;
    }
  }
  return true;
}
