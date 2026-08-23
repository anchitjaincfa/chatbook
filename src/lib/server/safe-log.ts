import "server-only";

/**
 * No-content-logging discipline helper. `logEvent` accepts ONLY this narrow, allowlisted event
 * shape — deliberately with no free-form `message`/`body`/`context` field — so a future route
 * handler reaching for "a logging function" gets something structurally awkward to leak chat
 * content through, instead of an easy `console.log(requestBody)`.
 */
export interface LogEvent {
  stage: string;
  status: "ok" | "error";
  durationMs?: number;
  tokenCount?: number;
  usdCents?: number;
  errorCode?: string;
}

const STRING_KEYS = new Set<keyof LogEvent>(["stage", "status", "errorCode"]);
const NUMBER_KEYS = new Set<keyof LogEvent>(["durationMs", "tokenCount", "usdCents"]);
const ALLOWED_KEYS = new Set<keyof LogEvent>([...STRING_KEYS, ...NUMBER_KEYS]);
const ALLOWED_STATUS = new Set(["ok", "error"]);

/**
 * Logs one structured event. TypeScript enforces the shape at compile time; at runtime this also
 * strips any extra fields and rejects the wrong type for a known field, so a caller that bypasses
 * types with `as any`/`as LogEvent` still can't smuggle arbitrary content through.
 */
export function logEvent(event: LogEvent): void {
  const safe: Record<string, string | number> = {};
  for (const key of Object.keys(event) as (keyof LogEvent)[]) {
    if (!ALLOWED_KEYS.has(key)) continue;
    const value = (event as unknown as Record<string, unknown>)[key];
    if (STRING_KEYS.has(key) && typeof value === "string") {
      safe[key] = value;
    } else if (NUMBER_KEYS.has(key) && typeof value === "number" && Number.isFinite(value)) {
      safe[key] = value;
    }
  }
  if (typeof safe.stage !== "string" || safe.stage.length === 0) return;
  if (typeof safe.status !== "string" || !ALLOWED_STATUS.has(safe.status)) return;

  console.log(JSON.stringify(safe));
}

/** Spread into a Response's headers to disable caching for run/budget-sensitive API routes. */
export function noStoreHeaders(): HeadersInit {
  return { "Cache-Control": "no-store" };
}
