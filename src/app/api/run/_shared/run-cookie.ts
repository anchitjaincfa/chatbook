import "server-only";
import { SignJWT, jwtVerify } from "jose";
import type { cookies } from "next/headers";

/**
 * Signed, short-lived HttpOnly "run ticket" cookie: the sibling of src/lib/server/session.ts's
 * `cb_session` cookie described in contracts/api.ts's RunTicketSchema header comment -- "the server
 * atomically reserves a budget ticket ... and returns it as a signed HttpOnly session cookie, not a
 * bearer token in the response body -- every subsequent /api/map,reduce,verify,compose call
 * authenticates via that cookie". POST /api/run/start sets this cookie after a successful
 * `reserveRun`; every other route in this group reads+verifies it server-side to recover
 * `{ runId, sessionHash }` and never trusts a client-supplied runId.
 *
 * This deliberately duplicates session.ts's small `getSigningSecret` pattern rather than importing
 * it: that helper isn't exported from session.ts, and session.ts is a frozen file outside this route
 * group's ownership (see the build brief -- "do not touch any other files"). Both this file and
 * session.ts key off the same `SESSION_SECRET` env var, matching session-hash.ts's documented
 * decision to keep the pilot's secret surface small.
 */

export const RUN_COOKIE_NAME = "cb_run";

/** Fallback TTL if a ticket's `expiresAt` can't be parsed -- matches session.ts's SESSION_TTL_SECONDS. */
const FALLBACK_RUN_TTL_SECONDS = 30 * 60;

export interface RunCookiePayload {
  runId: string;
  sessionHash: string;
}

function getSigningSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error(
      "SESSION_SECRET is not configured. Set a 32+ byte random secret in the environment before " +
        "issuing or verifying the run-ticket cookie (see .env.example)."
    );
  }
  return new TextEncoder().encode(secret);
}

/** Signs a run-ticket payload into a compact JWT, expiring after `ttlSeconds`. */
export async function createRunToken(payload: RunCookiePayload, ttlSeconds: number): Promise<string> {
  return new SignJWT({ runId: payload.runId, sessionHash: payload.sessionHash })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(getSigningSecret());
}

/** Verifies and decodes a run-ticket token. Returns null (never throws) on any invalid/expired token. */
export async function verifyRunToken(token: string): Promise<RunCookiePayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSigningSecret());
    if (typeof payload.runId !== "string" || payload.runId.length === 0) return null;
    if (typeof payload.sessionHash !== "string" || payload.sessionHash.length === 0) return null;
    return { runId: payload.runId, sessionHash: payload.sessionHash };
  } catch {
    return null;
  }
}

// Next.js 16 route handlers read/write cookies via the async `cookies()` API from "next/headers":
// `const cookieStore = await cookies();`. These helpers accept the already-awaited store, matching
// session.ts's convention.
type CookieStore = Awaited<ReturnType<typeof cookies>>;

const RUN_COOKIE_BASE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "strict" as const,
  path: "/",
};

/**
 * Whole seconds remaining until `expiresAt` (an ISO timestamp), floored at 1s so a cookie is never
 * written with a zero/negative maxAge. Falls back to FALLBACK_RUN_TTL_SECONDS if `expiresAt` is
 * unparseable or already in the past (defensive only -- reserveRun's ticket should always be fresh).
 */
export function ttlSecondsFromExpiresAt(expiresAt: string): number {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return FALLBACK_RUN_TTL_SECONDS;
  return Math.max(1, Math.floor(ms / 1000));
}

/** Signs `{runId, sessionHash}` and writes it as the HttpOnly/Secure/SameSite=Strict run cookie. */
export async function setRunCookie(cookieStore: CookieStore, payload: RunCookiePayload, ttlSeconds: number): Promise<void> {
  const token = await createRunToken(payload, ttlSeconds);
  cookieStore.set(RUN_COOKIE_NAME, token, { ...RUN_COOKIE_BASE_OPTIONS, maxAge: ttlSeconds });
}

/** Reads and verifies the run cookie, if present. Returns null if missing or invalid -- never throws. */
export async function readRunCookie(cookieStore: CookieStore): Promise<RunCookiePayload | null> {
  const token = cookieStore.get(RUN_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyRunToken(token);
}
