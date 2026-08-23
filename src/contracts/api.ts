import { z } from "zod";
import { MessageSchema } from "./messages";
import { ChunkSchema, ClusterSchema, OccurrenceSchema, VerifiedCallbackSchema } from "./pipeline";
import { BookDocumentSchema, PersonSchema } from "./book-document";

/**
 * Run-ticket lifecycle (round-2/round-4 locked design): the browser calls POST /api/run/start
 * BEFORE any model call. The server atomically reserves a budget ticket from the Supabase ledger
 * (src/lib/server) and returns it as a signed HttpOnly session cookie, not a bearer token in the
 * response body — every subsequent /api/map,reduce,verify,compose call authenticates via that
 * cookie and the server decrements the same ticket's remaining chunk/token/cost allowance.
 */
export const RunTicketSchema = z.object({
  runId: z.string(),
  maxInputTokens: z.number().int().positive(),
  maxChunks: z.number().int().positive(),
  maxUsdCents: z.number().int().positive(),
  consumedUsdCents: z.number().int().nonnegative().default(0),
  consumedChunks: z.number().int().nonnegative().default(0),
  expiresAt: z.string(),
});
export type RunTicket = z.infer<typeof RunTicketSchema>;

export const API_ERROR_CODES = [
  "invalid_request",
  "budget_exceeded",
  "run_not_found",
  "run_expired",
  "rate_limited",
  "upstream_error",
  "internal_error",
] as const;
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.enum(API_ERROR_CODES),
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ---- POST /api/run/start ----
export const RunStartRequestSchema = z.object({
  estimatedChunks: z.number().int().positive(),
  estimatedInputTokens: z.number().int().positive(),
});
export const RunStartResponseSchema = z.object({ runId: z.string(), expiresAt: z.string() });

// ---- POST /api/map ----
// One chunk of messages in, one chunk's occurrence candidates out. Called up to maxChunks times
// per run, p-limit(3) concurrency from the browser.
export const MapRequestSchema = z.object({
  chunk: ChunkSchema,
  messages: z.array(MessageSchema).min(1),
});
export const MapResponseSchema = z.object({
  chunkIndex: z.number().int().nonnegative(),
  occurrences: z.array(OccurrenceSchema),
});

// ---- POST /api/reduce ----
// The full compact ledger in, cluster hypotheses + draft chapter groupings out. One call per run.
export const ReduceRequestSchema = z.object({
  occurrences: z.array(OccurrenceSchema).min(1),
});
export const ReduceResponseSchema = z.object({
  clusters: z.array(ClusterSchema),
});

// ---- POST /api/verify ----
// Top cluster hypotheses + the exact source message windows around their claimed then/now IDs.
// thenMessages/nowMessages are separate arrays (not one flat `messages` list) because verify.ts's
// pipeline stage checks the model's citations against each side independently — collapsing them
// into one array would make it impossible to tell which claimed message is the origin vs. the
// callback. Only clusters returned here with verified:true are eligible to become callback blocks.
export const VerifyRequestSchema = z.object({
  clusters: z.array(ClusterSchema).min(1),
  sourceWindows: z.array(
    z.object({
      clusterId: z.string(),
      thenMessages: z.array(MessageSchema).min(1),
      nowMessages: z.array(MessageSchema).min(1),
    })
  ),
});
export const VerifyResponseSchema = z.object({
  verifiedCallbacks: z.array(VerifiedCallbackSchema),
});

// ---- POST /api/compose ----
// Everything gathered so far -> a schema-valid BookDocument. Only verified content may compose
// into callback blocks; non-literal narrative text must carry supportRefs per book-document.ts.
// `messages` carries the real Message rows the compose stage needs to resolve verbatim quote/
// callback text (every message referenced by any submitted occurrence's evidenceMessageIds or any
// verifiedCallback's thenMessageId/nowMessageIds — not the whole chat) — composeBook cannot honor
// its "every literal quote is verbatim source text" guarantee without this.
export const ComposeRequestSchema = z.object({
  occurrences: z.array(OccurrenceSchema),
  clusters: z.array(ClusterSchema),
  verifiedCallbacks: z.array(VerifiedCallbackSchema),
  people: z.array(PersonSchema),
  messages: z.array(MessageSchema),
  sourceMeta: z.object({
    digest: z.string(),
    messageCount: z.number().int().nonnegative(),
    dateRange: z.tuple([z.string(), z.string()]),
  }),
});
export const ComposeResponseSchema = z.object({
  book: BookDocumentSchema,
});
