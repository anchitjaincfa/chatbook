"use client";

import Link from "next/link";
import { ConsentGate } from "@/features/consent/consent-gate";

/**
 * Step 1 of the locked /create journey: consent first, upload UI disabled/hidden until it's
 * checked. The recap above the gate links to /data-flow and /terms rather than duplicating their
 * full text.
 */
export function ConsentAndUpload({
  consentChecked,
  onConsentChange,
  onFileSelected,
  fileInputDisabled,
}: {
  consentChecked: boolean;
  onConsentChange: (checked: boolean) => void;
  onFileSelected: (file: File) => void;
  fileInputDisabled: boolean;
}) {
  return (
    <section className="space-y-5">
      <p className="text-sm leading-relaxed text-ink-soft">
        This works with one export format today: a WhatsApp chat export as a{" "}
        <code className="rounded bg-paper-border/40 px-1 py-0.5 text-xs">.txt</code> file. Parsing
        that file happens entirely in your browser — the raw export is never uploaded as a file. If
        you continue past the parse report below, short excerpts of your messages are then sent
        through ChatBook&rsquo;s server to Claude (via Vercel AI Gateway) to draft chapters, quotes,
        and callbacks. See exactly what happens, step by step, on the{" "}
        <Link href="/data-flow" className="underline hover:text-accent">
          data handling page
        </Link>
        , and read the{" "}
        <Link href="/terms" className="underline hover:text-accent">
          Terms
        </Link>{" "}
        before uploading anything.
      </p>

      <ConsentGate checked={consentChecked} onCheckedChange={onConsentChange} />

      <div
        aria-disabled={!consentChecked}
        className={!consentChecked ? "pointer-events-none opacity-40" : ""}
      >
        <label className="block cursor-pointer rounded-2xl border border-dashed border-paper-border bg-paper p-8 text-center transition-colors hover:border-accent">
          <input
            type="file"
            accept=".txt"
            disabled={!consentChecked || fileInputDisabled}
            onChange={(e) => {
              const selected = e.target.files?.[0];
              e.target.value = ""; // allow re-selecting the same file
              if (selected) onFileSelected(selected);
            }}
            className="sr-only"
          />
          <p className="font-medium text-foreground">Upload a WhatsApp .txt export</p>
          <p className="mt-1 text-sm text-muted">Click to choose a file from your device.</p>
        </label>
      </div>
    </section>
  );
}
