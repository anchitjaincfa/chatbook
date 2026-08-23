import { Document, renderToBuffer } from "@react-pdf/renderer";
import type { BookDocument } from "../../contracts";
import { InteriorPage } from "./interior-page";
import { buildPeopleMap } from "./format";

/**
 * The full react-pdf document tree for a BookDocument: one `<Page>` per interior page, 24 total
 * for the fixed 12-spread hardcover preset. react-pdf pages are single pages, not spreads, so each
 * spread contributes spread.pages[0] then spread.pages[1] as two consecutive `<Page>` elements, in
 * spread order — this preserves left/right ordering across the whole book.
 */
export function BookPdfDocument({ book }: { book: BookDocument }) {
  const people = buildPeopleMap(book.people);
  return (
    <Document title={book.metadata.title} author={book.metadata.subtitle ?? book.metadata.title}>
      {book.spreads.flatMap((spread) =>
        spread.pages.map((page, i) => (
          <InteriorPage
            key={`${spread.id}:${i}`}
            page={page}
            printPreset={book.printPreset}
            people={people}
          />
        ))
      )}
    </Document>
  );
}

/**
 * Renders a validated BookDocument into a print-ready PDF buffer.
 *
 * Callers are responsible for validating `book` against BookDocumentSchema before calling this —
 * this function trusts its input's shape but does not re-validate it (see src/app/api/pdf/sample
 * for the validate-then-render call site).
 */
export async function renderBookToPdfBuffer(book: BookDocument): Promise<Buffer> {
  return renderToBuffer(<BookPdfDocument book={book} />);
}
