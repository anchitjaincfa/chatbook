/**
 * Web Worker entry point for parsing a WhatsApp .txt export off the main
 * thread. This lets a large multi-year export parse in the browser without
 * blocking the UI, and means the raw chat text never has to leave the client
 * to be normalized (per the locked architecture: "raw chat never crosses the
 * network in full, parsed client-side").
 *
 * Protocol:
 *   postMessage(rawText: string)  -> worker parses it
 *   onmessage: { ok: true, data: ParsedChat } | { ok: false, error: string }
 *
 * Not meant to be imported directly by app code — use
 * `parseWhatsAppExportInWorker` from `src/lib/whatsapp/parse-in-worker.ts`,
 * which wraps this worker in a promise-based API.
 */
import { parseWhatsAppExport } from "../lib/whatsapp/parse";
import type { ParsedChat } from "../contracts/messages";

export type WhatsAppParserWorkerResponse = { ok: true; data: ParsedChat } | { ok: false; error: string };

/**
 * Typed narrowly and cast rather than relying on ambient `WorkerGlobalScope`
 * types, since this project's tsconfig includes the `dom` lib (for the rest
 * of the app) rather than `webworker`, which would otherwise conflict.
 */
interface DedicatedWorkerLikeScope {
  onmessage: ((event: MessageEvent<string>) => void) | null;
  postMessage: (message: WhatsAppParserWorkerResponse) => void;
}

const ctx = self as unknown as DedicatedWorkerLikeScope;

ctx.onmessage = (event: MessageEvent<string>) => {
  try {
    const rawText = event.data;
    const data = parseWhatsAppExport(rawText);
    const response: WhatsAppParserWorkerResponse = { ok: true, data };
    ctx.postMessage(response);
  } catch (err) {
    const response: WhatsAppParserWorkerResponse = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    ctx.postMessage(response);
  }
};
