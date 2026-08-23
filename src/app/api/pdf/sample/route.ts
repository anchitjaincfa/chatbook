import { NextResponse } from "next/server";
import { BookDocumentSchema } from "../../../../contracts";
import { renderBookToPdfBuffer } from "../../../../lib/pdf/book-to-pdf";
import fixtureBookJson from "../../../../fixtures/fantasy-football/book.json";

// @react-pdf/renderer needs Node APIs (streams/buffers) — must not run on the Edge runtime.
export const runtime = "nodejs";

/**
 * GET /api/pdf/sample — renders the frozen fantasy-football fixture BookDocument to a real PDF.
 *
 * No-content-logging discipline: only status/timing/error metadata is ever logged here, never book
 * content or message text (title/subtitle/chapter text/quotes/etc. must never reach console.log).
 */
export async function GET() {
  const startedAt = Date.now();

  const parsed = BookDocumentSchema.safeParse(fixtureBookJson);
  if (!parsed.success) {
    // Fail loudly: the frozen fixture must always validate. Log only the validation failure shape,
    // never any book content.
    console.error("pdf/sample: fixture failed BookDocumentSchema validation", {
      issueCount: parsed.error.issues.length,
    });
    return NextResponse.json(
      { error: { code: "internal_error", message: "Fixture BookDocument failed schema validation." } },
      { status: 500 }
    );
  }

  try {
    const pdfBuffer = await renderBookToPdfBuffer(parsed.data);
    console.log("pdf/sample: rendered", {
      ms: Date.now() - startedAt,
      bytes: pdfBuffer.byteLength,
    });
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="dynasty-degenerates-sample.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("pdf/sample: render failed", {
      ms: Date.now() - startedAt,
      error: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      { error: { code: "internal_error", message: "PDF render failed." } },
      { status: 500 }
    );
  }
}
