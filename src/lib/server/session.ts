import "server-only";
import { SignJWT, jwtVerify } from "jose";
import type { cookies } from "next/headers";

/**
 * Signed, short-lived HttpOnly session handling (round-2/round-4 locked design: the run-ticket
 * cookie authenticates every /api/map,reduce,verify,compose call). The cookie payload carries only
 * a stable per-visitor `sessionId` (a random UUID, never a real identity) — that id is never sent
 * to Supabase directly; callers must derive `hashSessionId(sessionId)` (see session-hash.ts) before
 * it touches the database.
 */

export const SESSION_COOKIE_NAME = "cb_session";

/** Matches the RPC's default reservation TTL (chatbook_reserve_run p_ttl_minutes default 30). */
const SESSION_TTL_SECONDS = 30 * 60;

export interface SessionPayload {
  sessionId: string;
}

function getSigningSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error(
      "SESSION_SECRET is not configured. Set a 32+ byte random secret in the environment before " +
        "issuing or verifying session cookies (see .env.example)."
    );
  }
  return new TextEncoder().encode(secret);
}

/** Signs a session payload into a compact JWT, expiring after SESSION_TTL_SECONDS. */
export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ sessionId: payload.sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSigningSecret());
}

/** Verifies and decodes a session token. Returns null (never throws) on any invalid/expired token. */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSigningSecret());
    if (typeof payload.sessionId !== "string" || payload.sessionId.length === 0) {
      return null;
    }
    return { sessionId: payload.sessionId };
  } catch {
    return null;
  }
}

// Next.js 16 route handlers / server actions read and write cookies via the async `cookies()`
// API from "next/headers": `const cookieStore = await cookies();`. These helpers accept the
// already-awaited store so callers control when that await happens.
type CookieStore = Awaited<ReturnType<typeof cookies>>;

const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "strict" as const,
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

/** Reads and verifies the session cookie, if present. Returns null if missing or invalid. */
export async function readSessionId(cookieStore: CookieStore): Promise<string | null> {
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  return payload?.sessionId ?? null;
}

/**
 * Returns the visitor's existing sessionId (from a valid cookie) or mints a fresh one. Does NOT
 * write the cookie — call `setSessionCookie` with the result when `isNew` is true (or whenever you
 * want to refresh the cookie's expiry).
 */
export async function getOrCreateSessionId(
  cookieStore: CookieStore
): Promise<{ sessionId: string; isNew: boolean }> {
  const existing = await readSessionId(cookieStore);
  if (existing) return { sessionId: existing, isNew: false };
  return { sessionId: crypto.randomUUID(), isNew: true };
}

/** Signs `sessionId` and writes it as the HttpOnly/Secure/SameSite=Strict session cookie. */
export async function setSessionCookie(cookieStore: CookieStore, sessionId: string): Promise<void> {
  const token = await createSessionToken({ sessionId });
  cookieStore.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
}
