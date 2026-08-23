"use client";

import { BLOCK_TEXT_LIMITS, type Block, type CallbackMoment, type SpreadTemplate } from "@/contracts";
import { displayNameFor, formatTimestamp } from "./data";
import { EditableText } from "./EditableText";
import { EvidencePanel } from "./EvidencePanel";
import { blockEditKey, type BlockEdits } from "./useBookWorkspace";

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

function CallbackMomentCard({
  moment,
  role,
}: {
  moment: CallbackMoment;
  role: "then" | "now";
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
      <EvidencePanel refs={[moment.evidence]} />
    </div>
  );
}

export function BlockRenderer({
  block,
  blockIndex,
  spreadId,
  side,
  template,
  edits,
  onEdit,
}: {
  block: Block;
  blockIndex: number;
  spreadId: string;
  side: "left" | "right";
  template: SpreadTemplate;
  edits: BlockEdits;
  onEdit: (blockIndex: number, text: string) => void;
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
            <EvidencePanel refs={block.supportRefs} />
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
          <EvidencePanel refs={[block.evidence]} />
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

          {/* Then / now timeline — the flagship interaction: two moments, visibly separated in time. */}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch">
            <div className="space-y-2">
              <p className="text-[0.65rem] font-medium uppercase tracking-wide text-muted">Then</p>
              <CallbackMomentCard moment={block.then} role="then" />
            </div>
            <div className="hidden items-center justify-center text-accent sm:flex" aria-hidden>
              →
            </div>
            <div className="space-y-2">
              <p className="text-[0.65rem] font-medium uppercase tracking-wide text-muted">Now</p>
              <div className="space-y-2">
                {block.now.map((moment, i) => (
                  <CallbackMomentCard key={i} moment={moment} role="now" />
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
            <EvidencePanel refs={block.evidence} />
          </div>
        </div>
      );
    }

    default:
      return null;
  }
}
