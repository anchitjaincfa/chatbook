"use client";

import Link from "next/link";
import type { RunState } from "./useCreateFlow";

const PHASE_LABEL: Partial<Record<RunState["phase"], string>> = {
  starting: "Reserving a budget slot for your run…",
  reducing: "Finding recurring jokes, rivalries, and callbacks…",
  verifying: "Checking every callback against your original messages…",
  composing: "Laying out your book…",
};

/**
 * Steps 5–6 of the locked /create journey: live progress through map/reduce/verify/compose, and a
 * graceful, honest error state (never a raw stack trace) with a path back to /sample regardless of
 * which step failed or why -- this live path may not even be reachable yet in production.
 */
export function RunProgress({ run }: { run: RunState }) {
  if (run.phase === "idle" || run.phase === "done") return null;

  if (run.phase === "error") {
    return (
      <div className="rounded-xl border border-accent bg-accent/[0.06] p-5 text-sm text-ink-soft">
        <p className="font-medium text-accent">Couldn&rsquo;t generate your book.</p>
        <p className="mt-1">{run.message}</p>
        <p className="mt-2">
          This live-generation path is still new and may not be fully available yet. In the
          meantime, see the{" "}
          <Link href="/sample" className="underline hover:text-accent">
            sample book
          </Link>{" "}
          for the real thing.
        </p>
      </div>
    );
  }

  const label =
    run.phase === "mapping"
      ? `Reading chunk ${Math.min(run.completed + 1, run.total)} of ${run.total}…`
      : PHASE_LABEL[run.phase] ?? "Working…";

  return (
    <div className="flex items-center gap-3 rounded-xl border border-paper-border bg-paper p-5 text-sm text-ink-soft">
      <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-accent" aria-hidden />
      {label}
    </div>
  );
}
