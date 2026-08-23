-- Backfilled for reproducibility: this was applied directly to the live shared Supabase project
-- (isolated `chatbook` schema, alongside other unrelated projects) via the Supabase MCP tool during
-- initial bootstrap, before this migrations/ directory existed in the repo. It matches what's live.

create schema if not exists chatbook;

create table if not exists chatbook.waitlist (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  occasion text not null default 'fantasy-football',
  expected_copies integer not null default 1,
  deposit_intent boolean not null default false,
  occasion_date date,
  notes text
);
alter table chatbook.waitlist enable row level security;
-- No public policies: all access goes through server-side API routes / server actions using the
-- anon key, via the SECURITY DEFINER RPC functions below — never direct table grants.

create table if not exists chatbook.demo_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  session_hash text not null,
  status text not null default 'reserved' check (status in ('reserved','consuming','completed','expired','failed')),
  max_input_tokens integer not null,
  max_chunks integer not null,
  max_usd_cents integer not null,
  consumed_usd_cents integer not null default 0,
  consumed_chunks integer not null default 0
);
alter table chatbook.demo_runs enable row level security;
create index if not exists demo_runs_session_hash_idx on chatbook.demo_runs (session_hash);
create index if not exists demo_runs_created_at_idx on chatbook.demo_runs (session_hash, created_at desc);

-- Functions live in `public` (the only PostgREST-exposed schema by default) but operate on the
-- isolated `chatbook` schema's tables, so the anon key never needs direct table grants, only
-- execute on these narrow, purpose-built functions. Prefixed chatbook_ to avoid collisions with
-- other projects sharing this same Supabase project.

create or replace function public.chatbook_waitlist_insert(
  p_name text,
  p_email text,
  p_occasion text default 'fantasy-football',
  p_expected_copies integer default 1,
  p_deposit_intent boolean default false,
  p_occasion_date date default null,
  p_notes text default null
) returns uuid
language plpgsql
security definer
set search_path = chatbook, public
as $$
declare
  v_id uuid;
begin
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'invalid_request: name required';
  end if;
  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_request: valid email required';
  end if;

  insert into chatbook.waitlist (name, email, occasion, expected_copies, deposit_intent, occasion_date, notes)
  values (trim(p_name), lower(trim(p_email)), p_occasion, greatest(1, p_expected_copies), p_deposit_intent, p_occasion_date, p_notes)
  returning id into v_id;

  return v_id;
end;
$$;
grant execute on function public.chatbook_waitlist_insert(text,text,text,integer,boolean,date,text) to anon;

create or replace function public.chatbook_reserve_run(
  p_session_hash text,
  p_max_input_tokens integer,
  p_max_chunks integer,
  p_max_usd_cents integer,
  p_ttl_minutes integer default 30,
  p_daily_cap integer default 2
) returns chatbook.demo_runs
language plpgsql
security definer
set search_path = chatbook, public
as $$
declare
  v_count integer;
  v_run chatbook.demo_runs;
begin
  select count(*) into v_count
  from chatbook.demo_runs
  where session_hash = p_session_hash
    and created_at > now() - interval '24 hours';

  if v_count >= p_daily_cap then
    raise exception 'rate_limited: daily_cap_exceeded';
  end if;

  insert into chatbook.demo_runs (
    expires_at, session_hash, status, max_input_tokens, max_chunks, max_usd_cents
  ) values (
    now() + (p_ttl_minutes || ' minutes')::interval,
    p_session_hash, 'reserved', p_max_input_tokens, p_max_chunks, p_max_usd_cents
  )
  returning * into v_run;

  return v_run;
end;
$$;
grant execute on function public.chatbook_reserve_run(text,integer,integer,integer,integer,integer) to anon;

create or replace function public.chatbook_consume_run_budget(
  p_run_id uuid,
  p_session_hash text,
  p_add_usd_cents integer,
  p_add_chunks integer
) returns chatbook.demo_runs
language plpgsql
security definer
set search_path = chatbook, public
as $$
declare
  v_run chatbook.demo_runs;
begin
  select * into v_run from chatbook.demo_runs
  where id = p_run_id and session_hash = p_session_hash
  for update;

  if not found then
    raise exception 'run_not_found';
  end if;
  if v_run.expires_at < now() then
    update chatbook.demo_runs set status = 'expired' where id = p_run_id;
    raise exception 'run_expired';
  end if;
  if v_run.consumed_usd_cents + p_add_usd_cents > v_run.max_usd_cents
     or v_run.consumed_chunks + p_add_chunks > v_run.max_chunks then
    raise exception 'budget_exceeded';
  end if;

  update chatbook.demo_runs
  set consumed_usd_cents = consumed_usd_cents + p_add_usd_cents,
      consumed_chunks = consumed_chunks + p_add_chunks,
      status = 'consuming'
  where id = p_run_id
  returning * into v_run;

  return v_run;
end;
$$;
grant execute on function public.chatbook_consume_run_budget(uuid,text,integer,integer) to anon;
