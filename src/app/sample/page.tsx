import type { Metadata } from "next";
import { BookViewer, sampleBook, sampleChat } from "@/features/book";

export const metadata: Metadata = {
  title: "Dynasty Degenerates — a sample ChatBook",
  description:
    "A full 12-spread, 24-page sample book — Dynasty Degenerates — built by ChatBook's AI pipeline from a real 3-season fantasy football league chat. Every quote and callback traces to its source message.",
};

export default function SamplePage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-16 space-y-10">
      <section className="max-w-3xl space-y-4">
        <p className="text-sm font-medium uppercase tracking-widest text-accent">
          The flagship sample
        </p>
        <h1 className="font-serif-display text-4xl md:text-5xl leading-tight">
          {sampleBook.metadata.title}
        </h1>
        {sampleBook.metadata.subtitle && (
          <p className="font-serif-display italic text-xl text-ink-soft">
            {sampleBook.metadata.subtitle}
          </p>
        )}
        <p className="text-lg text-ink-soft leading-relaxed">
          This is a real book, built by a 5-stage AI pipeline from an actual{" "}
          {sampleChat.participants.length}-person, 3-season fantasy football league chat (
          {sampleChat.messageCount.toLocaleString()} messages,{" "}
          {new Date(sampleChat.dateRange[0]).getFullYear()}–{new Date(sampleChat.dateRange[1]).getFullYear()}
          ). Every quote and callback below is traceable to the original message — click &ldquo;Show
          source&rdquo; on any block to check it yourself. Flip through all {sampleBook.printPreset.spreadCount}{" "}
          spreads ({sampleBook.printPreset.interiorPageCount} pages) below, edit anything that
          needs it, and approve each page at the curator&rsquo;s desk before the PDF unlocks.
        </p>
      </section>

      <BookViewer />
    </div>
  );
}
