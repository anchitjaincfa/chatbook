"use client";

import Link from "next/link";
import type { ParsedChat } from "../../contracts/messages";
import { DEFAULT_RUN_BUDGET } from "../../contracts/pipeline";
import type { RunEstimate } from "./size-check";

/**
 * Step 2 of the locked /create journey: a cheap parse report shown entirely from client-side
 * parsing, before any network call. Also folds in the client-side cap check (step 4) right here,
 * since gating the email-capture step (step 3) on "is this even runnable" is better UX than
 * asking for an email first and only then discovering the export is too big.
 */
export function ParseReport({
  chat,
  estimate,
  withinBudget,
}: {
  chat: ParsedChat;
  estimate: RunEstimate;
  withinBudget: boolean;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-paper-border bg-paper p-6">
      <p className="text-sm font-medium uppercase tracking-widest text-accent">Parse report</p>

      <dl className="grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">Participants</dt>
          <dd className="mt-1 text-foreground">{chat.participants.join(", ") || "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Date range</dt>
          <dd className="mt-1 text-foreground">
            {chat.dateRange[0] ? new Date(chat.dateRange[0]).toLocaleDateString() : "—"} –{" "}
            {chat.dateRange[1] ? new Date(chat.dateRange[1]).toLocaleDateString() : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Messages</dt>
          <dd className="mt-1 text-foreground">{chat.messageCount.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Media items</dt>
          <dd className="mt-1 text-foreground">{chat.mediaCount.toLocaleString()}</dd>
        </div>
      </dl>

      {chat.parsingWarnings.length > 0 && (
        <div className="rounded-lg border border-accent/30 bg-accent/[0.05] p-3 text-sm text-ink-soft">
          <p className="font-medium text-accent">Parsing warnings</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {chat.parsingWarnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-muted">
        Estimated for the AI draft: ~{estimate.estimatedInputTokens.toLocaleString()} input tokens
        across {estimate.estimatedChunks} chunk{estimate.estimatedChunks === 1 ? "" : "s"} (live-demo
        budget: {DEFAULT_RUN_BUDGET.maxInputTokens.toLocaleString()} tokens /{" "}
        {DEFAULT_RUN_BUDGET.maxChunks} chunks).
      </p>

      {!withinBudget && (
        <div className="rounded-lg border border-accent bg-accent/[0.08] p-4 text-sm text-ink-soft">
          <p className="font-medium text-accent">
            This export is bigger than what the live demo can currently process.
          </p>
          <p className="mt-1">
            Try a shorter date range, or see what ChatBook produces on a full chat in the sample
            book.
          </p>
          <Link href="/sample" className="mt-2 inline-block underline hover:text-accent">
            See the sample book →
          </Link>
        </div>
      )}
    </div>
  );
}
