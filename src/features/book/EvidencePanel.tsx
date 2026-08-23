"use client";

import { useState } from "react";
import type { EvidenceRef } from "@/contracts";
import { formatTimestamp, messageById } from "./data";

/**
 * The product's core trust mechanism: every generated claim carries evidence back to the exact
 * source message(s). This resolves and renders that evidence on demand, from the same fixture
 * used to build the book — not just an assertion that it exists.
 */
export function EvidencePanel({ refs, label = "Show source" }: { refs: EvidenceRef[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const messageCount = new Set(refs.flatMap((r) => r.messageIds)).size;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-full border border-paper-border bg-background px-2.5 py-1 text-xs font-medium text-accent hover:bg-paper transition-colors"
      >
        <span aria-hidden className="text-[0.65rem]">{open ? "▾" : "▸"}</span>
        {open ? "Hide source" : label}
        <span className="text-muted">
          ({messageCount} message{messageCount === 1 ? "" : "s"})
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-lg border border-paper-border bg-background/60 p-3">
          {refs.map((ref, refIndex) =>
            ref.messageIds.map((messageId) => {
              const message = messageById.get(messageId);
              const isPrimary = messageId === ref.primaryMessageId;
              return (
                <div
                  key={`${refIndex}-${messageId}`}
                  className={`rounded-md border px-3 py-2 text-sm ${
                    isPrimary ? "border-accent/40 bg-accent/[0.06]" : "border-paper-border bg-paper"
                  }`}
                >
                  {message ? (
                    <>
                      <div className="flex items-center justify-between gap-3 text-xs text-muted">
                        <span className="font-medium text-ink-soft">{message.sender}</span>
                        <span>{formatTimestamp(message.timestamp)}</span>
                      </div>
                      <p className="mt-1 text-ink-soft">&ldquo;{message.text}&rdquo;</p>
                      {isPrimary && (
                        <span className="mt-1 inline-block text-[0.65rem] uppercase tracking-wide text-accent">
                          primary source
                        </span>
                      )}
                    </>
                  ) : (
                    <p className="text-muted italic">
                      Source message {messageId} not found in this chat export.
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
