import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy — ChatBook",
  description:
    "What ChatBook collects, what it doesn't, how long it's kept, and how to reach us with a privacy concern.",
};

const LAST_UPDATED = "August 23, 2026";
const CONTACT_EMAIL = "hello@chatbook.example";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-serif-display text-2xl">{title}</h2>
      <div className="space-y-3 text-ink-soft leading-relaxed">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16 space-y-14">
      <header className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-widest text-accent">Privacy</p>
        <h1 className="font-serif-display text-4xl leading-tight">
          What we collect, and what we don&rsquo;t
        </h1>
        <p className="text-lg text-ink-soft leading-relaxed">
          This is a plain-language privacy policy, written by a solo pilot, not a legal team. It
          tells you exactly what happens to your data. For the step-by-step mechanics of where a
          chat export actually goes when you generate a book, see the{" "}
          <Link href="/data-flow" className="underline hover:text-accent">
            data handling page
          </Link>{" "}
          — this page covers the policy; that one covers the plumbing.
        </p>
        <p className="text-sm text-muted">Last updated {LAST_UPDATED}.</p>
      </header>

      <Section title="What we collect">
        <ul className="list-disc space-y-1.5 pl-6">
          <li>
            <strong>Chat export content, only while it&rsquo;s actively being processed.</strong>{" "}
            When you upload a chat to generate a book draft, message excerpts are used to produce
            that draft. We don&rsquo;t keep a standing archive of your chat.
          </li>
          <li>
            <strong>Waitlist form details.</strong> If you join the pilot waitlist, we collect what
            you type into that form — name, email, occasion, and anything else you choose to
            include.
          </li>
          <li>
            <strong>Coarse technical metadata.</strong> To help prevent abuse of the pilot (bulk
            automated submissions, for example), we retain a hashed session identifier tied to your
            activity. We do not collect or retain your raw IP address.
          </li>
        </ul>
      </Section>

      <Section title="What we don't do">
        <ul className="list-disc space-y-1.5 pl-6">
          <li>We don&rsquo;t sell your data. Not chat content, not waitlist details, not anything.</li>
          <li>
            We don&rsquo;t train a model on your content. The AI pipeline reads your chat to
            generate your book — it isn&rsquo;t used as training data to improve anything beyond
            that one draft.
          </li>
        </ul>
      </Section>

      <Section title="How long things are kept">
        <ul className="list-disc space-y-1.5 pl-6">
          <li>
            <strong>Your chat export</strong> is parsed inside your own browser and is not saved to
            a database. To generate the draft itself, message excerpts are temporarily sent through
            ChatBook&rsquo;s server to Anthropic&rsquo;s API, via Vercel AI Gateway. Anthropic&rsquo;s
            standard API retention terms apply to that transit — typically up to roughly 30 days —
            and that retention is Anthropic&rsquo;s policy, not something ChatBook directly controls.
          </li>
          <li>
            <strong>Waitlist details</strong> are retained for as long as the pilot is active, so we
            can follow up with you about it.
          </li>
          <li>
            <strong>Abuse-prevention records</strong> (the hashed session identifier above) are kept
            briefly, then discarded.
          </li>
        </ul>
      </Section>

      <Section title="Your rights">
        <p>
          You can ask us to delete your waitlist data at any time — just email us (see below) and
          we&rsquo;ll remove it.
        </p>
      </Section>

      <Section title="Report a privacy concern">
        <p>
          If something about how your data was handled doesn&rsquo;t sit right with you, or you
          think we got something wrong on this page, email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-accent">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <p className="text-sm text-muted">
          Note: this is a placeholder address for the pilot — a real, monitored inbox needs to be
          wired up before launch.
        </p>
      </Section>
    </div>
  );
}
