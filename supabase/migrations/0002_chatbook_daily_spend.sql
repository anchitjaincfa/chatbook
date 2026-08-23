-- Global daily spend circuit breaker: sums consumed_usd_cents across ALL chatbook.demo_runs rows
-- created in the last 24 hours, for src/lib/server/circuit-breaker.ts to compare against a
-- configurable cap before allowing new runs. SECURITY DEFINER + explicit search_path + grant to
-- anon, matching the style of the existing chatbook_reserve_run / chatbook_consume_run_budget /
-- chatbook_waitlist_insert functions (0001, applied directly to the live project — not present in
-- this repo).

create or replace function public.chatbook_daily_spend_cents()
returns integer
language sql
security definer
set search_path = chatbook, public
as $$
  select coalesce(sum(consumed_usd_cents), 0)::integer
  from chatbook.demo_runs
  where created_at > now() - interval '24 hours';
$$;

grant execute on function public.chatbook_daily_spend_cents() to anon;
