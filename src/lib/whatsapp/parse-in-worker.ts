// BROWSER ONLY: this module constructs a `Worker`, which does not exist in
// Node/server environments. Only call `parseWhatsAppExportInWorker` from
// client-side code (e.g. the /create upload page's client component), never
// from a Server Component, Server Action, or route handler.
import type { ParsedChat } from "../../contracts/messages";
import type { WhatsAppParserWorkerResponse } from "../../workers/whatsapp-parser.worker";

/**
 * Parses a raw WhatsApp .txt export off the main thread via a dedicated Web
 * Worker, so the browser stays responsive on a large multi-year export.
 * Resolves with the ParsedChat on success, rejects with an Error otherwise.
 */
export function parseWhatsAppExportInWorker(rawText: string): Promise<ParsedChat> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("../../workers/whatsapp-parser.worker.ts", import.meta.url));
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    const cleanup = () => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      worker.terminate();
    };

    const onMessage = (event: MessageEvent<WhatsAppParserWorkerResponse>) => {
      cleanup();
      const response = event.data;
      if (response.ok) {
        resolve(response.data);
      } else {
        reject(new Error(response.error));
      }
    };

    const onError = (event: ErrorEvent) => {
      cleanup();
      reject(event.error instanceof Error ? event.error : new Error(event.message || "WhatsApp parser worker error"));
    };

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.postMessage(rawText);
  });
}
