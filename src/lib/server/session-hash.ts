import "server-only";
import { createHmac } from "node:crypto";

/**
 * Derives the `session_hash` sent to the `chatbook_reserve_run` / `chatbook_consume_run_budget`
 * RPCs: an HMAC-SHA256 of the visitor's session id, keyed by a server secret. Per the locked
 * privacy design (round 3: "store HMAC-derived identifiers only"), this is the ONLY per-visitor
 * identifier that may reach Supabase — never a raw session id, IP address, or other direct
 * identifier.
 *
 * Key choice: this reuses SESSION_SECRET (already configured in Vercel) rather than introducing a
 * new env var, to keep the secret surface small for this pilot. Trade-off: SESSION_SECRET now
 * serves two purposes (signing session cookies AND deriving abuse hashes), so rotating one
 * rotates both. If cookie-signing and abuse-hash derivation ever need to rotate independently
 * (e.g. because the abuse hash's exposure surface differs from the cookie's), split this into a
 * dedicated `ABUSE_HASH_SECRET` env var instead — flagged in the build report for the operator to
 * decide; not introduced here since adding an env var is outside this file's ownership.
 */
export function hashSessionId(sessionId: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error(
      "SESSION_SECRET is not configured. Cannot derive session_hash without a signing/HMAC secret."
    );
  }
  return createHmac("sha256", secret).update(sessionId).digest("hex");
}
