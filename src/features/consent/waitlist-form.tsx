"use client";

import { useActionState } from "react";
import { submitWaitlist, type WaitlistFormState } from "./actions";

const initialState: WaitlistFormState = { status: "idle" };

export function WaitlistForm() {
  const [state, formAction, pending] = useActionState(submitWaitlist, initialState);

  if (state.status === "success") {
    return <p className="text-sm text-ink-soft">{state.message}</p>;
  }

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm">
          Name
          <input
            name="name"
            required
            className="mt-1 w-full rounded-lg border border-paper-border bg-background px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm">
          Email
          <input
            type="email"
            name="email"
            required
            className="mt-1 w-full rounded-lg border border-paper-border bg-background px-3 py-2 text-sm"
          />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm">
          Occasion
          <select
            name="occasion"
            defaultValue="fantasy-football"
            className="mt-1 w-full rounded-lg border border-paper-border bg-background px-3 py-2 text-sm"
          >
            <option value="fantasy-football">Fantasy football league</option>
            <option value="anniversary">Anniversary / couple</option>
            <option value="family">Family group chat</option>
            <option value="friend-group">Friend group</option>
          </select>
        </label>
        <label className="text-sm">
          Expected copies
          <input
            type="number"
            name="expectedCopies"
            min={1}
            max={50}
            defaultValue={1}
            className="mt-1 w-full rounded-lg border border-paper-border bg-background px-3 py-2 text-sm"
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-soft">
        <input type="checkbox" name="depositIntent" className="rounded border-paper-border" />
        I&rsquo;d put down a deposit once checkout is open
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-accent-foreground hover:opacity-90 transition-opacity disabled:opacity-60"
      >
        {pending ? "Joining…" : "Join the pilot"}
      </button>
      {state.status === "error" && <p className="text-sm text-accent">{state.message}</p>}
    </form>
  );
}
