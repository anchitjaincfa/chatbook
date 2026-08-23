"use client";

import { useState } from "react";
import {
  BLOCK_TEXT_LIMITS,
  type Block,
  type CallbackMoment,
  type EvidenceRef,
  type SpreadTemplate,
} from "../../contracts/book-document";
import type { Message } from "../../contracts/messages";
import { EditableText } from "@/features/book";
import { blockEditKey, type BlockEdits } from "./useGeneratedBookWorkspace";

/**
 * Block-rendering for a freshly-generated book. Visually mirrors
 * `src/features/book/BlockRenderer.tsx` and `EvidencePanel.tsx` exactly (same markup/classes) but
 * takes `messageById` / `displayNameFor` as parameters instead of importing them from
 * `src/features/book/data.ts`, whose lookups are hardwired to the static sample fixture
 * (`sampleBook`/`sampleChat`) -- reusing those directly would make every "Show source" reveal on a
 * live-generated book say "not found," defeating the evidence-panel trust feature for exactly the
 * flow that most needs it. `src/features/book/**` is otherwise out of this feature's ownership, so
 * this is a parameterized sibling, not an edit to the original.
 */

function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(iso)
    );
  } catch {
    return iso;
  }
}

const SUPPORT_KIND_LABEL: Record<string, string> = {
  literal_quote: "exact quote",
  computed_fact: "computed fact",
  source_supported: "source-supported",
  interpretive: "editorial framing",
};

function SupportKindTag({ kind }: { kind: string }) {
  return (
    <span className="text-[0.65rem] uppercase tracking-wide text-muted">
      {SUPPORT_KIND_LABEL[kind] ?? kind}
    </span>
  );
}

function GeneratedEvidencePanel({
  refs,
  messageById,
  label = "Show source",
}: {
  refs: EvidenceRef[];
  messageById: ReadonlyMap<string, Message>;
  label?: string;
}) {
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

function CallbackMomentCard({
  moment,
  role,
  messageById,
  displayNameFor,
}: {
  moment: CallbackMoment;
  role: "then" | "now";
  messageById: ReadonlyMap<string, Message>;
  displayNameFor: (id: string) => string;
}) {
  return (
    <div
      className={`rounded-lg border px-3 py-2.5 ${
        role === "then" ? "border-paper-border bg-background/60" : "border-accent/30 bg-accent/[0.05]"
      }`}
    >
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span className="font-medium text-ink-soft">{displayNameFor(moment.speakerId)}</span>
        <span>{formatTimestamp(moment.timestamp)}</span>
      </div>
      <p className="mt-1 font-serif-display italic text-ink-soft">&ldquo;{moment.quote}&rdquo;</p>
      <GeneratedEvidencePanel refs={[moment.evidence]} messageById={messageById} />
    </div>
  );
}

export function GeneratedBlockRenderer({
  block,
  blockIndex,
  spreadId,
  side,
  template,
  edits,
  onEdit,
  messageById,
  displayNameFor,
}: {
  block: Block;
  blockIndex: number;
  spreadId: string;
  side: "left" | "right";
  template: SpreadTemplate;
  edits: BlockEdits;
  onEdit: (blockIndex: number, text: string) => void;
  messageById: ReadonlyMap<string, Message>;
  displayNameFor: (id: string) => string;
}) {
  const editKey = blockEditKey(spreadId, side, blockIndex);
  const isEdited = editKey in edits;

  switch (block.type) {
    case "heading": {
      const isOpener = template === "chapter-opener";
      return (
        <h3
          className={`font-serif-display ${
            isOpener ? "text-3xl md:text-4xl" : "text-xl"
          } leading-tight text-foreground`}
        >
          {block.text}
        </h3>
      );
    }

    case "narrative": {
      const text = edits[editKey] ?? block.text;
      return (
        <div className="space-y-1.5">
          <EditableText
            value={text}
            maxLength={BLOCK_TEXT_LIMITS.narrative}
            edited={isEdited}
            onChange={(next) => onEdit(blockIndex, next)}
            ariaLabel="Narrative text"
            className="font-sans text-ink-soft"
          />
          <div className="flex items-center gap-3">
            <SupportKindTag kind={block.supportKind} />
            <GeneratedEvidencePanel refs={block.supportRefs} messageById={messageById} />
          </div>
        </div>
      );
    }

    case "quote": {
      const text = edits[editKey] ?? block.text;
      return (
        <div className="space-y-1.5 rounded-lg border border-paper-border bg-background/50 px-4 py-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="font-medium text-ink-soft">{displayNameFor(block.speakerId)}</span>
            <span>{formatTimestamp(block.timestamp)}</span>
          </div>
          <EditableText
            value={text}
            maxLength={BLOCK_TEXT_LIMITS.quoteText}
            edited={isEdited}
            onChange={(next) => onEdit(blockIndex, next)}
            ariaLabel="Quote text"
            className="font-serif-display italic text-lg text-foreground"
          />
          <GeneratedEvidencePanel refs={[block.evidence]} messageById={messageById} />
        </div>
      );
    }

    case "callback": {
      const connectiveText = edits[editKey] ?? block.connectiveText;
      return (
        <div className="space-y-3 rounded-xl border border-accent/30 bg-accent/[0.03] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="font-serif-display text-lg text-foreground">{block.title}</p>
            <span className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-[0.65rem] font-medium uppercase tracking-wide text-accent-foreground">
              Verified callback
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch">
            <div className="space-y-2">
              <p className="text-[0.65rem] font-medium uppercase tracking-wide text-muted">Then</p>
              <CallbackMomentCard
                moment={block.then}
                role="then"
                messageById={messageById}
                displayNameFor={displayNameFor}
              />
            </div>
            <div className="hidden items-center justify-center text-accent sm:flex" aria-hidden>
              →
            </div>
            <div className="space-y-2">
              <p className="text-[0.65rem] font-medium uppercase tracking-wide text-muted">Now</p>
              <div className="space-y-2">
                {block.now.map((moment, i) => (
                  <CallbackMomentCard
                    key={i}
                    moment={moment}
                    role="now"
                    messageById={messageById}
                    displayNameFor={displayNameFor}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <EditableText
              value={connectiveText}
              maxLength={BLOCK_TEXT_LIMITS.callbackConnective}
              edited={isEdited}
              onChange={(next) => onEdit(blockIndex, next)}
              ariaLabel="Callback connective text"
              className="text-ink-soft"
            />
            <SupportKindTag kind={block.supportKind} />
          </div>
        </div>
      );
    }

    case "superlative": {
      const rationale = edits[editKey] ?? block.rationale;
      return (
        <div className="space-y-1.5 rounded-lg border border-paper-border bg-background/50 p-4">
          <p className="text-[0.65rem] font-medium uppercase tracking-wide text-accent">{block.title}</p>
          <p className="font-serif-display text-xl text-foreground">
            {block.winnerIds.map((id) => displayNameFor(id)).join(" & ")}
          </p>
          <EditableText
            value={rationale}
            maxLength={BLOCK_TEXT_LIMITS.superlativeRationale}
            edited={isEdited}
            onChange={(next) => onEdit(blockIndex, next)}
            ariaLabel="Superlative rationale"
            className="text-sm text-ink-soft"
          />
          <div className="flex items-center gap-3">
            <SupportKindTag kind={block.supportKind} />
            <GeneratedEvidencePanel refs={block.evidence} messageById={messageById} />
          </div>
        </div>
      );
    }

    default:
      return null;
  }
}
