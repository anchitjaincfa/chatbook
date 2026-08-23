"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  isBookFullyApproved,
  pageApprovalKey,
  type BookApprovalState,
  type BookDocument,
} from "@/contracts";

const STORAGE_KEY = "chatbook:sample:workspace:v1";

/** Edited block text, keyed by `${spreadId}:${side}:${blockIndex}`. */
export type BlockEdits = Record<string, string>;

type WorkspaceState = {
  approvals: BookApprovalState;
  edits: BlockEdits;
};

const EMPTY_WORKSPACE: WorkspaceState = { approvals: {}, edits: {} };

export function blockEditKey(spreadId: string, side: "left" | "right", blockIndex: number): string {
  return `${spreadId}:${side}:${blockIndex}`;
}

/**
 * sessionStorage is an external mutable store, so this hook is backed by a tiny module-level
 * subscribe/getSnapshot store (useSyncExternalStore) rather than setState-in-an-effect — that
 * keeps server and first-client render identical (an empty workspace) with no hydration
 * mismatch, and no cascading-render warning, while still hydrating the real snapshot on mount.
 */
let cachedRaw: string | null | undefined = undefined; // undefined = not read yet this module load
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

/**
 * Client-side curator's-desk state for the sample book: per-page approval plus per-block text
 * edits, persisted to sessionStorage so it survives navigation within the session (no backend,
 * no accounts — this is an MVP preview). Editing any block on a page always invalidates that
 * page's approval, per the product's core trust requirement.
 */
export function useBookWorkspace(book: BookDocument) {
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

  /** Editing a block's text: stores the override and hard-invalidates that page's approval. */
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
