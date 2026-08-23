"use client";

import { useState } from "react";
import { pageApprovalKey } from "@/contracts";
import { sampleBook } from "./data";
import { SpreadView } from "./SpreadView";
import { useBookWorkspace } from "./useBookWorkspace";

const PDF_HREF = "/api/pdf/sample";

export function BookViewer() {
  const [spreadIndex, setSpreadIndex] = useState(0);
  const workspace = useBookWorkspace(sampleBook);
  const spread = sampleBook.spreads[spreadIndex];
  const spreadCount = sampleBook.spreads.length;

  const goPrev = () => setSpreadIndex((i) => Math.max(0, i - 1));
  const goNext = () => setSpreadIndex((i) => Math.min(spreadCount - 1, i + 1));

  const handleEdit = (spreadId: string, side: "left" | "right", blockIndex: number, text: string) => {
    const pageKey = pageApprovalKey(spreadId, side);
    workspace.editBlock(pageKey, spreadId, side, blockIndex, text);
  };

  const progressPct = Math.round((workspace.approvedCount / workspace.totalPages) * 100);

  return (
    <div className="space-y-6">
      {/* Curator's desk progress + download gate */}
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
          {workspace.fullyApproved ? (
            <a
              href={PDF_HREF}
              className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground hover:opacity-90 transition-opacity"
            >
              Download PDF →
            </a>
          ) : (
            <span
              title="Approve every page — quotes, names, dates, and AI-written text — before the PDF unlocks."
              className="cursor-not-allowed rounded-full bg-paper-border px-5 py-2.5 text-sm font-medium text-muted"
            >
              Download PDF →
            </span>
          )}
          <p className="max-w-xs text-right text-xs text-muted">
            {workspace.fullyApproved
              ? "Every page has been reviewed. The print-ready PDF is ready."
              : "Unlocks once all 24 pages are approved at the curator's desk below."}
          </p>
        </div>
      </div>

      {/* Flip-style spread navigation */}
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
          {sampleBook.spreads.map((s, i) => (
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

      <SpreadView
        spread={spread}
        spreadNumber={spreadIndex + 1}
        approvals={workspace.approvals}
        edits={workspace.edits}
        onApprove={workspace.approvePage}
        onUnapprove={workspace.unapprovePage}
        onEdit={handleEdit}
      />
    </div>
  );
}
