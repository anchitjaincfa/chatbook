// Relative import, not the "@/contracts" alias: this repo has no vitest.config.ts, so Vitest
// can't resolve the tsconfig "@/*" path alias at all -- only relative imports work under `vitest
// run`. Matches the convention already used by every other unit-tested module in this codebase
// (e.g. src/lib/pipeline/*.ts), which all import contracts relatively for the same reason.
import { ApiErrorSchema } from "../../contracts/api";

export type ApiCallError = { code: string; message: string };
export type ApiCallResult<T> = { ok: true; data: T } | { ok: false; error: ApiCallError };

/**
 * POSTs JSON to one of the pipeline API routes (`/api/run/start`, `/api/map`, `/api/reduce`,
 * `/api/verify`, `/api/compose`) and normalizes every failure mode into one shape: a network
 * failure, a non-2xx response with a well-formed `ApiErrorSchema` body, and a non-2xx response
 * with an unreadable body (e.g. a 404 HTML page because the route isn't deployed in this
 * environment yet) all resolve, never throw.
 */
export async function postJson<T>(url: string, body: unknown): Promise<ApiCallResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    return {
      ok: false,
      error: {
        code: "network_error",
        message: "Couldn't reach ChatBook's server. Check your connection and try again.",
      },
    };
  }

  if (!response.ok) {
    let code = "internal_error";
    let message = `Request failed (${response.status}).`;
    try {
      const json: unknown = await response.json();
      const parsed = ApiErrorSchema.safeParse(json);
      if (parsed.success) {
        code = parsed.data.error.code;
        message = parsed.data.error.message;
      }
    } catch {
      // Non-JSON error body -- fall through to the generic status-code message above.
    }
    return { ok: false, error: { code, message } };
  }

  try {
    const data = (await response.json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: { code: "internal_error", message: "Received an unreadable response from the server." },
    };
  }
}

const FRIENDLY_MESSAGES: Record<string, string> = {
  budget_exceeded: "ChatBook's live demo has hit its usage budget for now.",
  rate_limited: "The AI model is getting a lot of requests right now — please try again in a minute.",
  upstream_error: "The AI model had a hiccup generating your book. This sometimes happens — please try again.",
  run_expired: "Your session timed out generating this book. Please start over.",
  run_not_found: "Your session timed out generating this book. Please start over.",
  invalid_request: "Something about this request wasn't valid. Please try again.",
  internal_error: "Something went wrong on ChatBook's end generating your book.",
  network_error: "Couldn't reach ChatBook's server — check your connection and try again.",
};

/** Maps an API error code to an honest, non-technical message for the run-progress UI. */
export function friendlyRunErrorMessage(error: ApiCallError): string {
  return FRIENDLY_MESSAGES[error.code] ?? error.message ?? "Something went wrong generating your book.";
}
