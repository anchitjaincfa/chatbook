import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms — ChatBook",
  description:
    "The terms for ChatBook's pilot: who can use it, what you're responsible for when you upload a chat, and what we're liable for if something goes wrong.",
};

const LAST_UPDATED = "August 23, 2026";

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

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16 space-y-14">
      <header className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-widest text-accent">Terms</p>
        <h1 className="font-serif-display text-4xl leading-tight">The rules of the pilot</h1>
        <p className="text-lg text-ink-soft leading-relaxed">
          ChatBook is a real, working pilot — not a mock-up, and not a company with a legal
          department yet. These terms are written in plain language on purpose. They still mean
          what they say. By uploading a chat export or joining the waitlist, you&rsquo;re agreeing
          to them.
        </p>
        <p className="text-sm text-muted">Last updated {LAST_UPDATED}.</p>
      </header>

      <Section title="1. Your authority over what you upload">
        <p>
          When you upload a chat export, you&rsquo;re telling us — and everyone else who might ever
          see the resulting book — that you lawfully obtained that content, and that you have the
          rights, permissions, and authority to upload it and to let ChatBook process, edit,
          reproduce, and share it back to you as directed.
        </p>
        <p>
          ChatBook does not contact, notify, or obtain permission from the other people in your
          chat. We have no way to know who they are or how to reach them, and we don&rsquo;t try.
          That responsibility is entirely yours. If you wouldn&rsquo;t be comfortable explaining to
          everyone in the chat that you turned it into a book, that&rsquo;s worth sitting with
          before you upload.
        </p>
      </Section>

      <Section title="2. Who this pilot is for">
        <p>
          This pilot is limited to <strong>US residents who are 18 or older</strong>, using
          ChatBook for <strong>private, personal use</strong>. It is not available to minors, and
          it is not for anyone using it on behalf of a business, agency, or other organization.
        </p>
        <p>
          Do not upload a chat that was created primarily by minors — a youth sports team chat, a
          classroom group, a kids&rsquo; friend group. If the participants were mostly under 18 when
          the conversation happened, it&rsquo;s not eligible for this pilot, regardless of who is
          doing the uploading.
        </p>
        <p>
          This one has no exceptions: content sexualizing minors is never permitted, in any form,
          under any circumstances. We will remove it, terminate access, and report it where the law
          requires.
        </p>
      </Section>

      <Section title="3. What ChatBook is for — and what it isn't">
        <p>
          ChatBook exists to turn a chat you were part of into a private personal keepsake — a book
          for the people who lived it. That&rsquo;s the only use case this pilot supports.
        </p>
        <p>ChatBook is not for:</p>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>Surveilling someone, or monitoring a chat you&rsquo;re not meant to be part of.</li>
          <li>Harassment, intimidation, or building a dossier on another person.</li>
          <li>
            Exposing someone&rsquo;s private communications to people who weren&rsquo;t part of the
            original conversation, without their knowledge.
          </li>
          <li>Impersonating anyone, or misrepresenting who said what.</li>
          <li>Defamatory content — the book should reflect what people actually said.</li>
          <li>
            Commercial exploitation of someone else&rsquo;s words or likeness, or public
            publication of a book built from someone else&rsquo;s private conversation.
          </li>
        </ul>
        <p>
          If we become aware of a use that falls into one of these categories, we&rsquo;ll remove
          the content and may end your access to the pilot.
        </p>
      </Section>

      <Section title="4. If someone objects to being included">
        <p>
          If a participant in the original chat tells you — or tells us — that they don&rsquo;t
          want to be included in the book, you agree to remove them wherever that&rsquo;s reasonably
          possible: their name, their quotes, their photos. We&rsquo;d rather a book be smaller and
          respect that objection than complete and ignore it.
        </p>
      </Section>

      <Section title="5. AI-generated content isn't guaranteed to be right">
        <p>
          ChatBook&rsquo;s pipeline reads your chat and drafts chapters, pull quotes, superlatives,
          and callbacks using AI. It is genuinely good at finding real patterns — but it can also
          get things wrong: misattribute a quote to the wrong person, miss context that changes the
          meaning of a message, or draft a narrative claim the chat doesn&rsquo;t actually support.
        </p>
        <p>
          Reviewing the draft is your responsibility, not ours. Every page in a ChatBook requires
          your explicit approval before it&rsquo;s treated as final — that review step exists
          specifically because the AI&rsquo;s first pass is a draft, not a verdict.
        </p>
      </Section>

      <Section title="6. Third-party rights in what you upload">
        <p>
          If content you upload implicates someone else&rsquo;s privacy, copyright, or publicity
          rights — a photo they took, a message they wrote, their likeness in an image — the
          responsibility for having the right to use that content sits with you, the uploader, not
          with ChatBook.
        </p>
      </Section>

      <Section title="7. Once you approve a page, it's approved">
        <p>
          If you sign off on a page during review and later decide you wish it read differently,
          that&rsquo;s not treated as a defect in the product — it&rsquo;s a decision you made during
          the review step that exists precisely so you can catch that kind of thing beforehand. Take
          the review seriously; it&rsquo;s there to protect you.
        </p>
      </Section>

      <Section title="8. Liability">
        <p>
          To the extent the law allows it, ChatBook&rsquo;s total liability arising out of an order
          is capped at the amount you actually paid for that order. Worth noting plainly: in this
          pilot, nothing is charged, so as things stand today that cap is effectively zero.
        </p>
        <p>
          This cap does not apply where the law doesn&rsquo;t allow it to — including fraud, willful
          misconduct, personal injury caused by negligence, and any consumer protection you&rsquo;re
          entitled to that can&rsquo;t be waived by agreement. Nothing in these terms limits
          liability where that would be unenforceable.
        </p>
      </Section>

      <Section title="9. About the pilot itself">
        <p>
          The waitlist and interest form you may fill out on this site is a non-binding expression
          of interest. Submitting it does not charge you anything, does not reserve production
          capacity, and does not guarantee a price or delivery date. It just tells us you&rsquo;re
          interested, so we can follow up.
        </p>
      </Section>

      <Section title="Questions">
        <p>
          These terms will keep evolving as the pilot does. If something here is unclear, or you
          think a specific use case isn&rsquo;t covered, reach out — see the contact details on the{" "}
          <a href="/privacy" className="underline hover:text-accent">
            privacy page
          </a>
          .
        </p>
      </Section>
    </div>
  );
}
