import "server-only";
import { getSupabaseServerClient } from "./supabase-client";

/**
 * Global daily spend circuit breaker, on top of (not instead of) the per-session budget in
 * run-budget.ts. Calls the `chatbook_daily_spend_cents()` RPC — see
 * supabase/migrations/0002_chatbook_daily_spend.sql, which is NOT yet applied to the live
 * Supabase project as of this build; it must be applied (via Supabase MCP or the CLI) before this
 * function will work in production. Until then this will throw an "unknown function" error.
 */

const DEFAULT_GLOBAL_DAILY_CAP_USD_CENTS = 1000; // $10.00/day

export interface GlobalDailyBudgetStatus {
  ok: boolean;
  spentUsdCents: number;
  capUsdCents: number;
}

function getCapUsdCents(): number {
  const raw = process.env.GLOBAL_DAILY_CAP_USD_CENTS;
  if (!raw) return DEFAULT_GLOBAL_DAILY_CAP_USD_CENTS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_GLOBAL_DAILY_CAP_USD_CENTS;
}

/**
 * Sums `consumed_usd_cents` across every `chatbook.demo_runs` row created in the last 24 hours
 * and compares it against the (env-configurable) global daily cap. Callers should check `ok`
 * before reserving/consuming further run budget and refuse new runs while it is false.
 */
export async function checkGlobalDailyBudget(): Promise<GlobalDailyBudgetStatus> {
  const supabase = getSupabaseServerClient();
  const capUsdCents = getCapUsdCents();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.rpc as any)("chatbook_daily_spend_cents");
  if (error) {
    throw new Error(`chatbook_daily_spend_cents RPC failed: ${error.message ?? "unknown error"}`);
  }
  const spentUsdCents = typeof data === "number" ? data : Number(data ?? 0);
  return {
    ok: spentUsdCents < capUsdCents,
    spentUsdCents,
    capUsdCents,
  };
}
