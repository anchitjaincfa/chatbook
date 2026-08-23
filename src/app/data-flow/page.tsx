import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How your data is handled — ChatBook",
  description:
    "Exactly where your chat export goes, step by step, when ChatBook generates a book draft — precise, not vague reassurance.",
};

const STEPS: { n: string; t: string; d: React.ReactNode }[] = [
  {
    n: "1",
    t: "Your file is parsed in your browser",
    d: (
      <>
        When you upload a chat export, it&rsquo;s read by a Web Worker running locally in your
        browser — not uploaded as a raw file to a server. The export itself never leaves your
        device wholesale.
      </>
    ),
  },
  {
    n: "2",
    t: "Excerpts are sent to Claude to draft your book",
    d: (
      <>
        To actually generate chapters, quotes, and callbacks, ChatBook needs an AI model to read
        the relevant message excerpts. Those excerpts are sent from ChatBook&rsquo;s server to
        Anthropic&rsquo;s Claude models, routed through Vercel AI Gateway. This is the one point
        where your content genuinely transits a server and reaches a third party — we&rsquo;re not
        going to pretend otherwise.
      </>
    ),
  },
  {
    n: "3",
    t: "ChatBook's own servers don't log the content",
    d: (
      <>
        The request passes through our server on its way to the model provider, but we don&rsquo;t
        log or store the content of those requests ourselves. What Anthropic retains on their side
        is governed by their own API terms — see the{" "}
        <Link href="/privacy" className="underline hover:text-accent">
          privacy page
        </Link>{" "}
        for the specifics on that.
      </>
    ),
  },
  {
    n: "4",
    t: "The draft comes back to your browser",
    d: (
      <>
        The model&rsquo;s output — a structured book draft: chapters, quotes, superlatives — is
        returned to your browser, where you review it, edit anything that&rsquo;s wrong, and
        approve it page by page.
      </>
    ),
  },
  {
    n: "5",
    t: "Nothing is saved unless you take an explicit action",
    d: (
      <>
        As of this pilot, there is no persistent database storing your book. Nothing is saved
        permanently unless and until you take an explicit action to save it — and honestly, this
        pilot doesn&rsquo;t have a &ldquo;save my book&rdquo; feature yet. We&rsquo;d rather tell you
        that plainly than let you assume more durability than actually exists today.
      </>
    ),
  },
];

export default function DataFlowPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16 space-y-14">
      <header className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-widest text-accent">Data handling</p>
        <h1 className="font-serif-display text-4xl leading-tight">
          Where your data actually goes
        </h1>
        <p className="text-lg text-ink-soft leading-relaxed">
          Not a vague reassurance — a precise, step-by-step account of what happens between the
          moment you upload a chat export and the moment a draft comes back to you. Some of your
          content does transit our server and reach a third-party model provider; we&rsquo;d rather
          say that plainly than claim something that isn&rsquo;t true.
        </p>
      </header>

      <ol className="space-y-8">
        {STEPS.map((s) => (
          <li key={s.n} className="flex gap-5 rounded-2xl border border-paper-border bg-paper p-6">
            <span className="font-serif-display text-3xl text-accent shrink-0 leading-none">
              {s.n}
            </span>
            <div className="space-y-1.5">
              <p className="font-medium">{s.t}</p>
              <p className="text-ink-soft leading-relaxed">{s.d}</p>
            </div>
          </li>
        ))}
      </ol>

      <section className="space-y-3">
        <h2 className="font-serif-display text-2xl">What we&rsquo;re not claiming</h2>
        <p className="text-ink-soft leading-relaxed">
          We won&rsquo;t tell you your data &ldquo;never leaves your browser&rdquo; or that any of
          this is &ldquo;100% private&rdquo; — it isn&rsquo;t, because message excerpts genuinely do
          travel through our server to Anthropic&rsquo;s API in order to generate your draft. What we
          can tell you precisely is which step does what, so you can decide for yourself whether
          that&rsquo;s a trade-off you&rsquo;re comfortable with. For the retention and policy
          details behind step 2, see the{" "}
          <Link href="/privacy" className="underline hover:text-accent">
            privacy page
          </Link>
          ; for what you&rsquo;re agreeing to when you upload, see the{" "}
          <Link href="/terms" className="underline hover:text-accent">
            terms
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
