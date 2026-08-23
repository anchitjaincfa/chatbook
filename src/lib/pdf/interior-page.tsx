import { Page, StyleSheet, View } from "@react-pdf/renderer";
import type { Page as ContractPage, PrintPreset } from "../../contracts";
import { PDF_COLORS } from "./palette";
import { BlockView } from "./blocks";
import type { PeopleMap } from "./format";

/**
 * Converts printPreset's bleed/safety/gutter into concrete per-side insets for one physical page.
 *
 * The page box (pageWidthPt x pageHeightPt) is treated as the trim size. `safetyPt` keeps text off
 * the trimmed edge on every side; `bleedPt` is added on top of that as an extra outer cushion (bleed
 * lives just outside the trim edge in real print, so content should stay clear of it too);
 * `gutterPt` is added only on the spine-facing side of each page (the inner edge of a spread, where
 * the book binding eats into the readable area) — the left page's spine is its right edge, the right
 * page's spine is its left edge.
 */
function insetsFor(side: "left" | "right", printPreset: PrintPreset) {
  const outer = printPreset.bleedPt + printPreset.safetyPt;
  const spine = outer + printPreset.gutterPt;
  return side === "left"
    ? { top: outer, bottom: outer, left: outer, right: spine }
    : { top: outer, bottom: outer, left: spine, right: outer };
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: PDF_COLORS.cream,
  },
  content: {
    flexGrow: 1,
    flexDirection: "column",
  },
});

/**
 * Renders one contract `Page` (a single physical print page — react-pdf pages are not spreads) as
 * a react-pdf `<Page>`. `wrap={false}` is deliberate: block text lengths are already schema-capped
 * (see BLOCK_TEXT_LIMITS in book-document.ts), so overflow is not expected in normal content, but
 * disabling react-pdf's automatic page-splitting guarantees the output always has exactly
 * printPreset.interiorPageCount physical pages rather than silently growing past 24 on dense input.
 */
export function InteriorPage({
  page,
  printPreset,
  people,
}: {
  page: ContractPage;
  printPreset: PrintPreset;
  people: PeopleMap;
}) {
  const insets = insetsFor(page.side, printPreset);
  return (
    <Page
      size={[printPreset.pageWidthPt, printPreset.pageHeightPt]}
      style={styles.page}
      wrap={false}
    >
      <View
        style={[
          styles.content,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        {page.blocks.map((block, i) => (
          <BlockView key={i} block={block} people={people} />
        ))}
      </View>
    </Page>
  );
}
