"use client";

import { useState } from "react";
import type { EmailState } from "./useCreateFlow";

/**
 * Step 3 of the locked /create journey: capture an email before starting the AI run. Submitting
 * saves the email via the `submitCreateEmail` server action and then kicks off the pipeline run
 * (wired in `useCreateFlow.submitEmail`).
 */
export function EmailCapture({
  state,
  onSubmit,
}: {
  state: EmailState;
  onSubmit: (name: string, email: string) => void;
}) {
  const [name, setName] = useState("");
  const [emailValue, setEmailValue] = useState("");
  const submitting = state.status === "submitting";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(name.trim() || "ChatBook user", emailValue.trim());
      }}
      className="space-y-4 rounded-2xl border border-paper-border bg-paper p-6"
    >
      <p className="text-sm font-medium uppercase tracking-widest text-accent">
        One more thing before we draft it
      </p>
      <p className="text-sm text-ink-soft">
        Leave your email so we can reach you about this book. This doesn&rsquo;t sign you up for
        anything else.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm">
          Name (optional)
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ChatBook user"
            disabled={submitting}
            className="mt-1 w-full rounded-lg border border-paper-border bg-background px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm">
          Email
          <input
            type="email"
            required
            value={emailValue}
            onChange={(e) => setEmailValue(e.target.value)}
            disabled={submitting}
            className="mt-1 w-full rounded-lg border border-paper-border bg-background px-3 py-2 text-sm"
          />
        </label>
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {submitting ? "Saving…" : "Generate my book →"}
      </button>
      {state.status === "error" && <p className="text-sm text-accent">{state.message}</p>}
    </form>
  );
}
