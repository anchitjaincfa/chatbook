"use client";

import Link from "next/link";
import {
  ConsentAndUpload,
  EmailCapture,
  GeneratedBookViewer,
  ParseError,
  ParseReport,
  RunProgress,
  useCreateFlow,
} from "@/features/create";

export default function CreatePage() {
  const flow = useCreateFlow();
  const { file, email, run } = flow;

  return (
    <div className="mx-auto max-w-4xl space-y-10 px-6 py-16">
      <section className="max-w-2xl space-y-3">
        <p className="text-sm font-medium uppercase tracking-widest text-accent">
          Try it on your own chat
        </p>
        <h1 className="font-serif-display text-4xl leading-tight md:text-5xl">
          Make your own ChatBook
        </h1>
        <p className="text-lg leading-relaxed text-ink-soft">
          Upload a real WhatsApp export and watch the same 5-stage pipeline that built the{" "}
          <Link href="/sample" className="underline hover:text-accent">
            sample book
          </Link>{" "}
          run on your own chat, right here.
        </p>
      </section>

      <ConsentAndUpload
        consentChecked={flow.consentChecked}
        onConsentChange={flow.setConsentChecked}
        onFileSelected={flow.handleFileSelected}
        fileInputDisabled={file.status === "parsing"}
      />

      {file.status === "parsing" && (
        <p className="text-sm text-muted">Parsing {file.fileName} in your browser…</p>
      )}

      {file.status === "error" && <ParseError message={file.message} />}

      {file.status === "parsed" && (
        <>
          <ParseReport chat={file.chat} estimate={file.estimate} withinBudget={file.withinBudget} />

          {file.withinBudget && run.phase === "idle" && (
            <EmailCapture state={email} onSubmit={flow.submitEmail} />
          )}
        </>
      )}

      <RunProgress run={run} />

      {run.phase === "error" && file.status === "parsed" && file.withinBudget && (
        <div>
          <button
            type="button"
            onClick={flow.retryGeneration}
            className="rounded-full border border-paper-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-paper"
          >
            Try again
          </button>
        </div>
      )}

      {run.phase === "done" && file.status === "parsed" && (
        <GeneratedBookViewer book={run.book} messages={file.chat.messages} />
      )}
    </div>
  );
}
