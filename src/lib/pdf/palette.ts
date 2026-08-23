/**
 * Print palette for the PDF renderer.
 *
 * react-pdf does not read the web app's Tailwind/CSS at all, so these are hand-picked hex values
 * chosen to be conceptually consistent with the web app's warm editorial look (cream / ink / rust
 * accent) without literally sharing any stylesheet.
 */
export const PDF_COLORS = {
  cream: "#faf6ee",
  ink: "#241f19",
  inkMuted: "#6b6259",
  accent: "#b5502f",
  accentSoft: "#f0ded2",
  cardBg: "#fffdf8",
  border: "#ddd0bf",
} as const;

/**
 * Built-in PDF standard fonts only (Helvetica / Times) — react-pdf can register custom fonts, but
 * that requires embedding font files/network fetches, which is out of scope for this pass. See the
 * final report for this simplification.
 */
export const PDF_FONTS = {
  heading: "Helvetica-Bold",
  bodySerif: "Times-Roman",
  bodySerifItalic: "Times-Italic",
  bodySerifBold: "Times-Bold",
  label: "Helvetica-Bold",
} as const;
