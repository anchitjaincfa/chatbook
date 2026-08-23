"use client";

import Link from "next/link";

export function ConsentGate({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <div className="rounded-2xl border border-paper-border bg-paper p-5">
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onCheckedChange(e.target.checked)}
          required
          className="mt-1 h-4 w-4 shrink-0 rounded border-paper-border"
        />
        <span className="text-ink-soft leading-relaxed">
          I&rsquo;m 18 or older and participated in this chat or am otherwise authorized to use it.
          I have a reasonable basis to believe creating a private personal book will not violate
          anyone&rsquo;s privacy or rights, and I will review all content before printing or
          sharing it. I&rsquo;ve read and agree to the{" "}
          <Link href="/terms" className="underline hover:text-accent">
            Terms
          </Link>
          .
          <br />
          <span className="mt-2 block text-muted">
            ChatBook does not notify chat participants or obtain their permission for you. Do not
            upload a chat obtained through unauthorized access.
          </span>
        </span>
      </label>
    </div>
  );
}
