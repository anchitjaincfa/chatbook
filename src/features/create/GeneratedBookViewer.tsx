"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { pageApprovalKey, type BookDocument } from "../../contracts/book-document";
import type { Message } from "../../contracts/messages";
import { GeneratedSpreadView } from "./GeneratedSpreadView";
import { useGeneratedBookWorkspace } from "./useGeneratedBookWorkspace";

/**
 * The freshly-composed-book counterpart to `src/features/book/BookViewer.tsx` -- same curator's
 * desk / flip-preview experience, fed a live `BookDocument` from `/api/compose` instead of the
 * static sample fixture.
 *
 * PDF export: intentionally not wired here. `/api/pdf/sample` (src/app/api/pdf/sample/route.ts) is
 * fixture-specific, and building a generic `/api/pdf` route is outside this feature's ownership
 * (src/app/api/**). Proposed shape for a future pass: `POST /api/pdf` with a `BookDocument` body,
 * returning the same PDF bytes `/api/pdf/sample` produces for the fixture -- reusing
 * `src/lib/pdf/book-to-pdf.ts`'s generic BookDocument -> PDF renderer if one exists there.
 */
export function GeneratedBookViewer({ book, messages }: { book: BookDocument; messages: Message[] }) {
  const [spreadIndex, setSpreadIndex] = useState(0);
  const workspace = useGeneratedBookWorkspace(book);

  const messageById = useMemo(() => new Map(messages.map((m) => [m.id, m] as const)), [messages]);
  const personById = useMemo(
    () => new Map(book.people.map((p) => [p.id, p.displayName] as const)),
    [book.people]
  );
  const displayNameFor = (id: string) => personById.get(id) ?? id;
  const chapterTitleFor = (spreadId: string) =>
    book.chapters.find((c) => c.spreadIds.includes(spreadId))?.title;

  const spread = book.spreads[spreadIndex];
  const spreadCount = book.spreads.length;

  const goPrev = () => setSpreadIndex((i) => Math.max(0, i - 1));
  const goNext = () => setSpreadIndex((i) => Math.min(spreadCount - 1, i + 1));

  const handleEdit = (spreadId: string, side: "left" | "right", blockIndex: number, text: string) => {
    const pageKey = pageApprovalKey(spreadId, side);
    workspace.editBlock(pageKey, spreadId, side, blockIndex, text);
  };

  const progressPct =
    workspace.totalPages > 0 ? Math.round((workspace.approvedCount / workspace.totalPages) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-paper-border bg-paper p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex-1 space-y-2">
          <div className="flex items-baseline justify-between text-sm">
            <p className="font-medium text-foreground">
              {workspace.approvedCount}/{workspace.totalPages} pages approved
            </p>
            <p className="text-muted">The curator&rsquo;s desk</p>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-background">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <span
            title="Live PDF export for your own book isn't wired up in this pass."
            className="cursor-not-allowed rounded-full bg-paper-border px-5 py-2.5 text-sm font-medium text-muted"
          >
            PDF export coming soon
          </span>
          <p className="max-w-xs text-right text-xs text-muted">
            Try the{" "}
            <Link href="/sample" className="underline hover:text-accent">
              sample book&rsquo;s download
            </Link>{" "}
            to see the real print format.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={goPrev}
          disabled={spreadIndex === 0}
          className="rounded-full border border-paper-border px-4 py-2 text-sm font-medium hover:bg-paper disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
        >
          ← Previous spread
        </button>
        <div className="flex items-center gap-1.5">
          {book.spreads.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSpreadIndex(i)}
              aria-label={`Go to spread ${i + 1}`}
              aria-current={i === spreadIndex}
              className={`h-2 w-2 rounded-full transition-colors ${
                i === spreadIndex ? "bg-accent" : "bg-paper-border hover:bg-muted"
              }`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={goNext}
          disabled={spreadIndex === spreadCount - 1}
          className="rounded-full border border-paper-border px-4 py-2 text-sm font-medium hover:bg-paper disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
        >
          Next spread →
        </button>
      </div>

      <GeneratedSpreadView
        spread={spread}
        spreadNumber={spreadIndex + 1}
        spreadCount={spreadCount}
        chapterTitle={chapterTitleFor(spread.id)}
        approvals={workspace.approvals}
        edits={workspace.edits}
        onApprove={workspace.approvePage}
        onUnapprove={workspace.unapprovePage}
        onEdit={handleEdit}
        messageById={messageById}
        displayNameFor={displayNameFor}
      />
    </div>
  );
}
