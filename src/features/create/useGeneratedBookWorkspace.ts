"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  isBookFullyApproved,
  pageApprovalKey,
  type BookApprovalState,
  type BookDocument,
} from "../../contracts/book-document";

/**
 * Curator's-desk approval/edit state for a freshly-generated book from the live `/create` flow.
 * This deliberately duplicates `src/features/book/useBookWorkspace.ts`'s logic rather than
 * importing it: that hook is generic in its `book` parameter, but its `STORAGE_KEY` is a fixed
 * module-level constant ("chatbook:sample:workspace:v1"), not parameterized by book -- reusing it
 * directly here would make a freshly-generated book share (and collide with) the sample book's
 * sessionStorage approvals whenever spread IDs happen to match. Out of this feature's ownership to
 * fix upstream, so a small, separately-keyed copy avoids the collision instead.
 */
const STORAGE_KEY = "chatbook:create:workspace:v1";

export type BlockEdits = Record<string, string>;

type WorkspaceState = {
  approvals: BookApprovalState;
  edits: BlockEdits;
};

const EMPTY_WORKSPACE: WorkspaceState = { approvals: {}, edits: {} };

export function blockEditKey(spreadId: string, side: "left" | "right", blockIndex: number): string {
  return `${spreadId}:${side}:${blockIndex}`;
}

let cachedRaw: string | null | undefined = undefined;
let cachedSnapshot: WorkspaceState = EMPTY_WORKSPACE;
const listeners = new Set<() => void>();

function parseRaw(raw: string | null): WorkspaceState {
  if (!raw) return EMPTY_WORKSPACE;
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    return { approvals: parsed.approvals ?? {}, edits: parsed.edits ?? {} };
  } catch {
    return EMPTY_WORKSPACE;
  }
}

function getSnapshot(): WorkspaceState {
  if (typeof window === "undefined") return EMPTY_WORKSPACE;
  const raw = window.sessionStorage.getItem(STORAGE_KEY);
  if (raw === cachedRaw) return cachedSnapshot;
  cachedRaw = raw;
  cachedSnapshot = parseRaw(raw);
  return cachedSnapshot;
}

function getServerSnapshot(): WorkspaceState {
  return EMPTY_WORKSPACE;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function writeSnapshot(next: WorkspaceState) {
  cachedSnapshot = next;
  cachedRaw = JSON.stringify(next);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, cachedRaw);
    } catch {
      // sessionStorage can throw in private-browsing edge cases; approval state just won't persist.
    }
  }
  listeners.forEach((l) => l());
}

export function useGeneratedBookWorkspace(book: BookDocument) {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const approvePage = useCallback((pageKey: string) => {
    const prev = getSnapshot();
    writeSnapshot({
      ...prev,
      approvals: {
        ...prev.approvals,
        [pageKey]: {
          approved: true,
          approvedAt: new Date().toISOString(),
          editedByUser: prev.approvals[pageKey]?.editedByUser ?? false,
        },
      },
    });
  }, []);

  const unapprovePage = useCallback((pageKey: string) => {
    const prev = getSnapshot();
    const existing = prev.approvals[pageKey];
    if (!existing) return;
    writeSnapshot({
      ...prev,
      approvals: { ...prev.approvals, [pageKey]: { ...existing, approved: false } },
    });
  }, []);

  const editBlock = useCallback(
    (pageKey: string, spreadId: string, side: "left" | "right", blockIndex: number, text: string) => {
      const key = blockEditKey(spreadId, side, blockIndex);
      const prev = getSnapshot();
      writeSnapshot({
        edits: { ...prev.edits, [key]: text },
        approvals: {
          ...prev.approvals,
          [pageKey]: {
            approved: false,
            approvedAt: prev.approvals[pageKey]?.approvedAt,
            editedByUser: true,
          },
        },
      });
    },
    []
  );

  const approvedCount = book.spreads.reduce((count, spread) => {
    return (
      count +
      spread.pages.filter((page) => state.approvals[pageApprovalKey(spread.id, page.side)]?.approved).length
    );
  }, 0);
  const totalPages = book.spreads.length * 2;
  const fullyApproved = isBookFullyApproved(book, state.approvals);

  return {
    approvals: state.approvals,
    edits: state.edits,
    approvePage,
    unapprovePage,
    editBlock,
    approvedCount,
    totalPages,
    fullyApproved,
  };
}
