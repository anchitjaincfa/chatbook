"use client";

import Link from "next/link";

export function ParseError({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-accent bg-accent/[0.06] p-5 text-sm text-ink-soft">
      <p className="font-medium text-accent">Couldn&rsquo;t parse this file.</p>
      <p className="mt-1">{message}</p>
      <p className="mt-2">
        Double-check it&rsquo;s a WhatsApp chat export saved as a .txt file (WhatsApp → chat → Export
        chat → Without media). See the{" "}
        <Link href="/data-flow" className="underline hover:text-accent">
          data handling page
        </Link>{" "}
        for format details, or take a look at the{" "}
        <Link href="/sample" className="underline hover:text-accent">
          sample book
        </Link>{" "}
        instead.
      </p>
    </div>
  );
}
