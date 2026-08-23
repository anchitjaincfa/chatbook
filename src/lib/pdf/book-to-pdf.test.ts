import { describe, expect, it } from "vitest";
import { BookDocumentSchema, PRINT_PRESET } from "../../contracts";
import { renderBookToPdfBuffer } from "./book-to-pdf";
import fixtureBookJson from "../../fixtures/fantasy-football/book.json";

/**
 * Counts `/Type /Page` object dictionaries in a raw PDF buffer, excluding `/Type /Pages` (the page
 * tree root) which contains `/Type /Page` as a substring. The character immediately following
 * "Page" in a real page object is whitespace or a delimiter, never "s".
 */
function countPdfPages(buffer: Buffer): number {
  const text = buffer.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page[^s]/g);
  return matches ? matches.length : 0;
}

describe("renderBookToPdfBuffer", () => {
  it("renders the fantasy-football fixture into a valid, exactly-24-page PDF", async () => {
    const book = BookDocumentSchema.parse(fixtureBookJson);

    const buffer = await renderBookToPdfBuffer(book);

    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");

    const pageCount = countPdfPages(buffer);
    expect(pageCount).toBe(PRINT_PRESET.interiorPageCount);
    expect(pageCount).toBe(24);

    expect(buffer.byteLength).toBeGreaterThan(0);
  });
});
