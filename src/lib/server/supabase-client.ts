import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase client. Uses the publishable/anon key deliberately — every operation this
 * app needs goes through narrow `chatbook_*` SECURITY DEFINER RPC functions (see
 * supabase/migrations), never direct table access, so the anon key's RLS restrictions are the
 * point, not a gap. This file is owned by the bootstrap pass; add new files alongside it (e.g.
 * budget.ts) rather than editing this one, to keep parallel build batches conflict-free.
 */
let client: ReturnType<typeof createClient> | null = null;

export function getSupabaseServerClient() {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL / SUPABASE_ANON_KEY are not configured");
  }
  client = createClient(url, key, {
    auth: { persistSession: false },
  });
  return client;
}
