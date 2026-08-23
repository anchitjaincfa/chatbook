"use client";

import { useCallback, useState } from "react";
import pLimit from "p-limit";
import type { BookDocument, Person } from "../../contracts/book-document";
import type { ParsedChat } from "../../contracts/messages";
import type { Chunk, Cluster, Occurrence, VerifiedCallback } from "../../contracts/pipeline";
import { chunkMessages, resolveChunkMessages } from "../../lib/pipeline/extract";
import { parseWhatsAppExportInWorker } from "../../lib/whatsapp/parse-in-worker";
import { submitCreateEmail } from "./actions";
import { friendlyRunErrorMessage, postJson } from "./api-client";
import { digestParsedChat } from "./digest";
import { estimateRun, isWithinBudget, type RunEstimate } from "./size-check";
import { buildSourceWindows } from "./source-windows";

/** Chunk-map concurrency, per the locked architecture. */
const MAP_CONCURRENCY = 3;

export type FileState =
  | { status: "idle" }
  | { status: "parsing"; fileName: string }
  | { status: "error"; message: string }
  | { status: "parsed"; chat: ParsedChat; estimate: RunEstimate; withinBudget: boolean };

export type EmailState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "submitted" }
  | { status: "error"; message: string };

export type RunState =
  | { phase: "idle" }
  | { phase: "starting" }
  | { phase: "mapping"; completed: number; total: number }
  | { phase: "reducing" }
  | { phase: "verifying" }
  | { phase: "composing" }
  | { phase: "done"; book: BookDocument }
  | { phase: "error"; message: string };

/**
 * Orchestrates the whole live `/create` journey: consent -> browser-side parse -> cap check ->
 * email capture -> the 5-stage pipeline run (`/api/run/start` -> `/api/map` x N, `p-limit(3)` ->
 * `/api/reduce` -> `/api/verify` -> `/api/compose`) -> a rendered `BookDocument`.
 *
 * The API routes this calls (`/api/run/start`, `/api/map`, `/api/reduce`, `/api/verify`,
 * `/api/compose`) are built by a parallel workstream and may not exist yet in this worktree --
 * every call goes through `postJson`, which turns a missing/erroring route into a graceful,
 * honest error state rather than an unhandled exception.
 */
export function useCreateFlow() {
  const [consentChecked, setConsentChecked] = useState(false);
  const [file, setFile] = useState<FileState>({ status: "idle" });
  const [email, setEmail] = useState<EmailState>({ status: "idle" });
  const [run, setRun] = useState<RunState>({ phase: "idle" });

  const handleFileSelected = useCallback(async (selected: File) => {
    setFile({ status: "parsing", fileName: selected.name });
    setEmail({ status: "idle" });
    setRun({ phase: "idle" });
    try {
      const text = await selected.text();
      const chat = await parseWhatsAppExportInWorker(text);
      const estimate = estimateRun(chat);
      setFile({ status: "parsed", chat, estimate, withinBudget: isWithinBudget(estimate) });
    } catch (err) {
      setFile({
        status: "error",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Couldn't parse this file. Is it a WhatsApp .txt export?",
      });
    }
  }, []);

  const runPipeline = useCallback(async (chat: ParsedChat, estimate: RunEstimate) => {
    setRun({ phase: "starting" });
    const startResult = await postJson<{ runId: string; expiresAt: string }>("/api/run/start", {
      estimatedChunks: estimate.estimatedChunks,
      estimatedInputTokens: estimate.estimatedInputTokens,
    });
    if (!startResult.ok) {
      setRun({ phase: "error", message: friendlyRunErrorMessage(startResult.error) });
      return;
    }

    const chunks: Chunk[] = chunkMessages(chat.messages);
    const total = chunks.length;
    let completed = 0;
    setRun({ phase: "mapping", completed: 0, total });

    const limit = pLimit(MAP_CONCURRENCY);
    const occurrenceResults: Occurrence[][] = new Array(chunks.length).fill([]);
    let mapError: { code: string; message: string } | null = null;

    await Promise.all(
      chunks.map((chunk) =>
        limit(async () => {
          if (mapError) return;
          const chunkMessagesResolved = resolveChunkMessages(chunk, chat.messages);
          const result = await postJson<{ chunkIndex: number; occurrences: Occurrence[] }>("/api/map", {
            chunk,
            messages: chunkMessagesResolved,
          });
          if (!result.ok) {
            mapError = result.error;
            return;
          }
          occurrenceResults[chunk.chunkIndex] = result.data.occurrences;
          completed += 1;
          setRun({ phase: "mapping", completed, total });
        })
      )
    );

    if (mapError) {
      setRun({ phase: "error", message: friendlyRunErrorMessage(mapError) });
      return;
    }

    const occurrences = occurrenceResults.flat();

    setRun({ phase: "reducing" });
    const reduceResult = await postJson<{ clusters: Cluster[] }>("/api/reduce", { occurrences });
    if (!reduceResult.ok) {
      setRun({ phase: "error", message: friendlyRunErrorMessage(reduceResult.error) });
      return;
    }
    const clusters = reduceResult.data.clusters;

    setRun({ phase: "verifying" });
    const sourceWindows = buildSourceWindows(clusters, occurrences, chat.messages);
    const verifyResult = await postJson<{ verifiedCallbacks: VerifiedCallback[] }>("/api/verify", {
      clusters,
      sourceWindows,
    });
    if (!verifyResult.ok) {
      setRun({ phase: "error", message: friendlyRunErrorMessage(verifyResult.error) });
      return;
    }
    const verifiedCallbacks = verifyResult.data.verifiedCallbacks;

    setRun({ phase: "composing" });
    // WhatsApp .txt exports carry each message's sender as a plain display name, not a separate
    // ID -- ParsedChat.participants is that same set of names, so Person.id === displayName here.
    const people: Person[] = chat.participants.map((name) => ({ id: name, displayName: name }));
    // compose.ts needs real Message rows to resolve verbatim quote/callback text -- send only the
    // ones actually referenced (every occurrence's evidenceMessageIds + every verifiedCallback's
    // then/now message ids), not the whole chat, to keep the request body bounded.
    const referencedMessageIds = new Set<string>();
    for (const occurrence of occurrences) {
      occurrence.evidenceMessageIds.forEach((id) => referencedMessageIds.add(id));
    }
    for (const callback of verifiedCallbacks) {
      referencedMessageIds.add(callback.thenMessageId);
      callback.nowMessageIds.forEach((id) => referencedMessageIds.add(id));
    }
    const composeMessages = chat.messages.filter((m) => referencedMessageIds.has(m.id));
    const composeResult = await postJson<{ book: BookDocument }>("/api/compose", {
      occurrences,
      clusters,
      verifiedCallbacks,
      people,
      messages: composeMessages,
      sourceMeta: {
        digest: digestParsedChat(chat),
        messageCount: chat.messageCount,
        dateRange: chat.dateRange,
      },
    });
    if (!composeResult.ok) {
      setRun({ phase: "error", message: friendlyRunErrorMessage(composeResult.error) });
      return;
    }

    setRun({ phase: "done", book: composeResult.data.book });
  }, []);

  const submitEmail = useCallback(
    async (name: string, emailAddress: string) => {
      if (file.status !== "parsed" || !file.withinBudget) return;
      setEmail({ status: "submitting" });
      const result = await submitCreateEmail({ name, email: emailAddress });
      if (result.status !== "success") {
        setEmail({ status: "error", message: result.message });
        return;
      }
      setEmail({ status: "submitted" });
      await runPipeline(file.chat, file.estimate);
    },
    [file, runPipeline]
  );

  const retryGeneration = useCallback(async () => {
    if (file.status !== "parsed" || !file.withinBudget || email.status !== "submitted") return;
    await runPipeline(file.chat, file.estimate);
  }, [file, email, runPipeline]);

  const reset = useCallback(() => {
    setFile({ status: "idle" });
    setEmail({ status: "idle" });
    setRun({ phase: "idle" });
  }, []);

  return {
    consentChecked,
    setConsentChecked,
    file,
    handleFileSelected,
    email,
    submitEmail,
    run,
    retryGeneration,
    reset,
  };
}
