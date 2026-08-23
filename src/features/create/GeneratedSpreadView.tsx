"use client";

import {
  pageApprovalKey,
  type BookApprovalState,
  type Page,
  type Spread,
  type SpreadTemplate,
} from "../../contracts/book-document";
import type { Message } from "../../contracts/messages";
import { ApprovalControl } from "@/features/book";
import { GeneratedBlockRenderer } from "./GeneratedBlockRenderer";
import type { BlockEdits } from "./useGeneratedBookWorkspace";

function blocksContainerClassName(template: SpreadTemplate): string {
  if (template === "quote-grid") return "grid gap-3 sm:grid-cols-1";
  return "space-y-4";
}

function pageFrameClassName(template: SpreadTemplate): string {
  if (template === "chapter-opener") {
    return "flex flex-col justify-center text-center bg-gradient-to-b from-accent/[0.04] to-transparent";
  }
  return "";
}

function PageColumn({
  page,
  spreadId,
  template,
  pageNumber,
  approvals,
  edits,
  onApprove,
  onUnapprove,
  onEdit,
  messageById,
  displayNameFor,
}: {
  page: Page;
  spreadId: string;
  template: SpreadTemplate;
  pageNumber: number;
  approvals: BookApprovalState;
  edits: BlockEdits;
  onApprove: (key: string) => void;
  onUnapprove: (key: string) => void;
  onEdit: (spreadId: string, side: "left" | "right", blockIndex: number, text: string) => void;
  messageById: ReadonlyMap<string, Message>;
  displayNameFor: (id: string) => string;
}) {
  const pageKey = pageApprovalKey(spreadId, page.side);
  const approval = approvals[pageKey];

  return (
    <div
      className={`flex min-h-[420px] flex-col rounded-xl border border-paper-border bg-paper p-6 shadow-sm ${pageFrameClassName(
        template
      )}`}
    >
      <div className={`flex-1 ${blocksContainerClassName(template)}`}>
        {page.blocks.map((block, blockIndex) => (
          <GeneratedBlockRenderer
            key={blockIndex}
            block={block}
            blockIndex={blockIndex}
            spreadId={spreadId}
            side={page.side}
            template={template}
            edits={edits}
            onEdit={(idx, text) => onEdit(spreadId, page.side, idx, text)}
            messageById={messageById}
            displayNameFor={displayNameFor}
          />
        ))}
      </div>
      <div className="mt-6 space-y-2">
        <ApprovalControl
          pageLabel={`page ${pageNumber}`}
          approved={approval?.approved ?? false}
          editedByUser={approval?.editedByUser ?? false}
          approvedAt={approval?.approvedAt}
          onApprove={() => onApprove(pageKey)}
          onUnapprove={() => onUnapprove(pageKey)}
        />
        <p className="text-right text-xs text-muted">page {pageNumber}</p>
      </div>
    </div>
  );
}

/**
 * Mirrors `src/features/book/SpreadView.tsx` -- same layout/markup -- but takes `chapterTitle`,
 * `messageById`, and `displayNameFor` as props instead of importing `chapterTitleFor` from
 * `src/features/book/data.ts`, which is hardwired to the sample fixture's chapters.
 */
export function GeneratedSpreadView({
  spread,
  spreadNumber,
  spreadCount,
  chapterTitle,
  approvals,
  edits,
  onApprove,
  onUnapprove,
  onEdit,
  messageById,
  displayNameFor,
}: {
  spread: Spread;
  spreadNumber: number;
  spreadCount: number;
  chapterTitle: string | undefined;
  approvals: BookApprovalState;
  edits: BlockEdits;
  onApprove: (key: string) => void;
  onUnapprove: (key: string) => void;
  onEdit: (spreadId: string, side: "left" | "right", blockIndex: number, text: string) => void;
  messageById: ReadonlyMap<string, Message>;
  displayNameFor: (id: string) => string;
}) {
  const [leftPage, rightPage] = spread.pages;
  const firstPageNumber = (spreadNumber - 1) * 2 + 1;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-xs text-muted">
        <span>{chapterTitle && <span className="font-medium text-accent">{chapterTitle}</span>}</span>
        <span className="uppercase tracking-wide">
          Spread {spreadNumber} of {spreadCount} · {spread.template.replace("-", " ")}
        </span>
      </div>
      <div className="grid gap-1 rounded-2xl bg-paper-border/40 p-1 sm:grid-cols-2">
        <PageColumn
          page={leftPage}
          spreadId={spread.id}
          template={spread.template}
          pageNumber={firstPageNumber}
          approvals={approvals}
          edits={edits}
          onApprove={onApprove}
          onUnapprove={onUnapprove}
          onEdit={onEdit}
          messageById={messageById}
          displayNameFor={displayNameFor}
        />
        <PageColumn
          page={rightPage}
          spreadId={spread.id}
          template={spread.template}
          pageNumber={firstPageNumber + 1}
          approvals={approvals}
          edits={edits}
          onApprove={onApprove}
          onUnapprove={onUnapprove}
          onEdit={onEdit}
          messageById={messageById}
          displayNameFor={displayNameFor}
        />
      </div>
    </div>
  );
}
