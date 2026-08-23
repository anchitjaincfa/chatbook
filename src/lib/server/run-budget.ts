import "server-only";
import { getSupabaseServerClient } from "./supabase-client";
import { API_ERROR_CODES } from "@/contracts/api";
import type { RunTicket } from "@/contracts/api";
import type { RunBudget } from "@/contracts/pipeline";

/**
 * Thin wrappers around the two run-budget RPCs (`chatbook_reserve_run`,
 * `chatbook_consume_run_budget`), mapping their Postgres-raised exceptions to the app's
 * `ApiErrorSchema` error codes (see contracts/api.ts) and mapping the returned
 * `chatbook.demo_runs` row shape to `RunTicket`.
 */

export type RunBudgetErrorCode = (typeof API_ERROR_CODES)[number];

export class RunBudgetError extends Error {
  readonly code: RunBudgetErrorCode;

  constructor(code: RunBudgetErrorCode, message: string) {
    super(message);
    this.name = "RunBudgetError";
    this.code = code;
  }
}

/** Shape of a `chatbook.demo_runs` row as returned by the RPCs (snake_case, per the DB schema). */
interface DemoRunRow {
  id: string;
  created_at: string;
  expires_at: string;
  session_hash: string;
  status: string;
  max_input_tokens: number;
  max_chunks: number;
  max_usd_cents: number;
  consumed_usd_cents: number;
  consumed_chunks: number;
}

function toRunTicket(row: DemoRunRow): RunTicket {
  return {
    runId: row.id,
    maxInputTokens: row.max_input_tokens,
    maxChunks: row.max_chunks,
    maxUsdCents: row.max_usd_cents,
    consumedUsdCents: row.consumed_usd_cents,
    consumedChunks: row.consumed_chunks,
    expiresAt: row.expires_at,
  };
}

/**
 * Maps a Supabase/Postgres error (from a `RAISE EXCEPTION 'code: message'`-style RPC failure) to
 * a typed `RunBudgetError`. The RPCs raise messages prefixed with a stable error tag (e.g.
 * `rate_limited: daily_cap_exceeded`, `run_not_found`, `run_expired`, `budget_exceeded`); this
 * checks for those tags as substrings so it's resilient to the exact wording after the prefix.
 */
function mapSupabaseError(error: { message?: string | null } | null | undefined): RunBudgetError {
  const message = error?.message ?? "";
  if (message.includes("rate_limited")) {
    return new RunBudgetError("rate_limited", "Daily run limit reached for this session. Try again tomorrow.");
  }
  if (message.includes("run_not_found")) {
    return new RunBudgetError("run_not_found", "This run could not be found.");
  }
  if (message.includes("run_expired")) {
    return new RunBudgetError("run_expired", "This run has expired.");
  }
  if (message.includes("budget_exceeded")) {
    return new RunBudgetError("budget_exceeded", "This run has exhausted its budget.");
  }
  return new RunBudgetError(
    "upstream_error",
    message.length > 0 ? message : "Unexpected error from the run-budget database call."
  );
}

/**
 * Atomically reserves a new run budget ticket for `sessionHash`, subject to the daily-cap
 * rate limit enforced inside `chatbook_reserve_run`. Throws `RunBudgetError` (code
 * `"rate_limited"` for the daily-cap case) on failure.
 */
export async function reserveRun(sessionHash: string, budget: RunBudget): Promise<RunTicket> {
  const supabase = getSupabaseServerClient();
  // supabase-js's rpc() types its args param from a generated Database type we don't have for
  // this pilot's hand-written RPC functions; the eslint-disable is scoped to this one untyped
  // call, not a broad escape hatch. (Same pattern as src/features/consent/actions.ts.)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.rpc as any)("chatbook_reserve_run", {
    p_session_hash: sessionHash,
    p_max_input_tokens: budget.maxInputTokens,
    p_max_chunks: budget.maxChunks,
    p_max_usd_cents: budget.maxUsdCents,
  });
  if (error) throw mapSupabaseError(error);
  if (!data) throw new RunBudgetError("internal_error", "chatbook_reserve_run returned no row.");
  return toRunTicket(data as DemoRunRow);
}

/**
 * Atomically increments a reserved run's consumed usage. Throws `RunBudgetError` with code
 * `"run_not_found"`, `"run_expired"`, or `"budget_exceeded"` as raised by
 * `chatbook_consume_run_budget`.
 */
export async function consumeRunBudget(
  runId: string,
  sessionHash: string,
  addUsdCents: number,
  addChunks: number
): Promise<RunTicket> {
  const supabase = getSupabaseServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.rpc as any)("chatbook_consume_run_budget", {
    p_run_id: runId,
    p_session_hash: sessionHash,
    p_add_usd_cents: addUsdCents,
    p_add_chunks: addChunks,
  });
  if (error) throw mapSupabaseError(error);
  if (!data) throw new RunBudgetError("internal_error", "chatbook_consume_run_budget returned no row.");
  return toRunTicket(data as DemoRunRow);
}
