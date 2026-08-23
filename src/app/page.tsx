import Link from "next/link";
import { WaitlistForm } from "@/features/consent/waitlist-form";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-16 space-y-24">
      <section className="grid gap-10 md:grid-cols-2 md:items-center">
        <div className="space-y-6">
          <p className="text-sm font-medium uppercase tracking-widest text-accent">
            For your fantasy football league chat
          </p>
          <h1 className="font-serif-display text-4xl md:text-5xl leading-tight">
            Five years of chaos. One book worth reading.
          </h1>
          <p className="text-lg text-ink-soft leading-relaxed">
            ChatBook reads your league&rsquo;s group chat and finds the ~100 pages worth keeping —
            the drafts, the trash talk, the curses that never die. It doesn&rsquo;t just export your
            messages. It edits them into chapters, quotes, and verified callbacks, and builds a real
            hardcover book.
          </p>
          <div className="flex flex-wrap gap-4 pt-2">
            <Link
              href="/sample"
              className="rounded-full bg-accent px-6 py-3 text-sm font-medium text-accent-foreground hover:opacity-90 transition-opacity"
            >
              See the sample book →
            </Link>
            <Link
              href="/create"
              className="rounded-full border border-paper-border px-6 py-3 text-sm font-medium hover:bg-paper transition-colors"
            >
              Try your own chat
            </Link>
          </div>
        </div>
        <div className="rounded-2xl border border-paper-border bg-paper p-6 shadow-sm">
          <p className="font-serif-display italic text-lg leading-relaxed text-ink-soft">
            &ldquo;Two years and two more &lsquo;bulletproof&rsquo; round-1 picks later, the league
            had seen enough to call it a pattern.&rdquo;
          </p>
          <p className="mt-4 text-sm text-muted">
            — a verified &ldquo;Then &amp; Now&rdquo; callback spread, generated from a real league
            chat. Every quote on this page traces back to the exact message it came from.
          </p>
        </div>
      </section>

      <section className="space-y-8">
        <h2 className="font-serif-display text-2xl">How it works</h2>
        <ol className="grid gap-6 md:grid-cols-4 text-sm">
          {[
            {
              n: "1",
              t: "Upload your export",
              d: "One WhatsApp .txt export. Parsed in your browser — nothing is saved until you say so.",
            },
            {
              n: "2",
              t: "AI finds the story",
              d: "A multi-pass pipeline finds recurring jokes, rivalries, and callbacks — and verifies every one against the original messages before trusting it.",
            },
            {
              n: "3",
              t: "You review everything",
              d: "Every quote, chapter, and superlative is yours to approve, edit, or remove — page by page, before anything is final.",
            },
            {
              n: "4",
              t: "A real book",
              d: "A 12-spread, 24-page print-ready hardcover layout you can download today.",
            },
          ].map((s) => (
            <li key={s.n} className="space-y-2">
              <span className="font-serif-display text-3xl text-accent">{s.n}</span>
              <p className="font-medium">{s.t}</p>
              <p className="text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-10 md:grid-cols-2">
        <div className="space-y-4">
          <h2 className="font-serif-display text-2xl">Before you upload anything</h2>
          <ul className="space-y-3 text-sm text-ink-soft">
            <li>
              <strong>Format:</strong> one WhatsApp .txt export for this pilot. iMessage, Messenger,
              and Discord are on the roadmap, not built yet.
            </li>
            <li>
              <strong>Price:</strong> books are expected to start around $149 for the first hardcover
              copy — a real quoted price, not the deposit itself. Nothing is charged in this pilot.
            </li>
            <li>
              <strong>Who this is for:</strong> private, personal use only, by someone 18+ with the
              authority to use the chat. Read the full{" "}
              <Link href="/terms" className="underline hover:text-accent">
                terms
              </Link>{" "}
              before uploading.
            </li>
            <li>
              <strong>Your data:</strong> processed to build your preview, never sold, never used to
              train a model beyond your own book. Full breakdown on the{" "}
              <Link href="/data-flow" className="underline hover:text-accent">
                data handling page
              </Link>
              .
            </li>
          </ul>
        </div>
        <div id="waitlist" className="rounded-2xl border border-paper-border bg-paper p-6">
          <h2 className="font-serif-display text-2xl mb-1">Join the pilot</h2>
          <p className="text-sm text-muted mb-5">
            This is a non-binding expression of interest — it doesn&rsquo;t charge you or reserve
            production capacity.
          </p>
          <WaitlistForm />
        </div>
      </section>
    </div>
  );
}
