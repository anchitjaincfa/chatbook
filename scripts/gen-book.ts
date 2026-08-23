/**
 * Hand-authored flagship sample BookDocument for the "Dynasty Degenerates" fantasy football
 * fixture, built and schema-validated in TypeScript (not raw JSON) so every EvidenceRef is
 * type-checked against real message IDs from messages.json rather than hand-typed and hoped for.
 * Run: npx tsx scripts/gen-book.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  BookDocumentSchema,
  PRINT_PRESET,
  type BookDocument,
  type EvidenceRef,
  type Spread,
} from "../src/contracts/book-document";
import type { ParsedChat } from "../src/contracts/messages";

const parsed: ParsedChat = JSON.parse(
  readFileSync(new URL("../src/fixtures/fantasy-football/messages.json", import.meta.url), "utf-8")
);
const byId = new Map(parsed.messages.map((m) => [m.id, m]));
const byIndex = parsed.messages; // index === array position by construction

function find(index: number) {
  const m = byIndex[index];
  if (!m) throw new Error(`no message at index ${index}`);
  return m;
}
function ev(primaryIndex: number, ...otherIndexes: number[]): EvidenceRef {
  const primary = find(primaryIndex);
  const ids = [primary.id, ...otherIndexes.map((i) => find(i).id)];
  return { primaryMessageId: primary.id, messageIds: Array.from(new Set(ids)) };
}
function quoteBlock(index: number, overrideText?: string) {
  const m = find(index);
  return {
    type: "quote" as const,
    text: overrideText ?? m.text,
    speakerId: m.sender.toLowerCase(),
    timestamp: m.timestamp,
    evidence: ev(index),
  };
}
function callbackMoment(index: number, overrideText?: string) {
  const m = find(index);
  return {
    quote: overrideText ?? m.text,
    speakerId: m.sender.toLowerCase(),
    timestamp: m.timestamp,
    evidence: ev(index),
  };
}

const people = ["jake", "marcus", "priya", "dev", "sam", "liz", "tony", "nina"].map((id) => ({
  id,
  displayName: id[0].toUpperCase() + id.slice(1),
}));

const spreads: Spread[] = [
  // ---- Chapter: The Draft & The Curse ----
  {
    id: "sp-01",
    chapterId: "ch-draft",
    template: "chapter-opener",
    pages: [
      {
        side: "left",
        blocks: [
          { type: "heading", text: "The Draft & The Curse" },
          {
            type: "narrative",
            text: "Every August, Dev drafts a running back in round one and calls it bulletproof. Three seasons running, that running back has not made it to January.",
            supportKind: "source_supported",
            supportRefs: [ev(3, 5, 33, 53)],
          },
        ],
      },
      {
        side: "right",
        blocks: [
          { type: "heading", text: "Draft Day, Every Year" },
          {
            type: "narrative",
            text: "Same league, same optimism, same ending. Here's how round one has gone since 2023.",
            supportKind: "interpretive",
            supportRefs: [ev(4, 34, 54)],
          },
        ],
      },
    ],
  },
  {
    id: "sp-02",
    chapterId: "ch-draft",
    template: "moment",
    pages: [
      {
        side: "left",
        blocks: [
          quoteBlock(5),
          {
            type: "narrative",
            text: "Round 1, 2023: Breece Hall. Out for the season by mid-December.",
            supportKind: "source_supported",
            supportRefs: [ev(22, 3)],
          },
        ],
      },
      {
        side: "right",
        blocks: [
          quoteBlock(33),
          {
            type: "narrative",
            text: "Round 1, 2024: Bijan Robinson. Tweaked his knee in garbage time by December.",
            supportKind: "source_supported",
            supportRefs: [ev(44, 33)],
          },
        ],
      },
    ],
  },
  {
    id: "sp-03",
    chapterId: "ch-draft",
    template: "then-now",
    pages: [
      {
        side: "left",
        blocks: [
          { type: "heading", text: "The Round 1 Curse" },
          {
            type: "callback",
            title: "Bulletproof, Allegedly",
            then: callbackMoment(5),
            now: [callbackMoment(65)],
            connectiveText:
              "Two years and two more ‘bulletproof’ round-1 picks later, the league had seen enough to call it a pattern.",
            supportKind: "source_supported",
            verified: true,
          },
        ],
      },
      {
        side: "right",
        blocks: [
          quoteBlock(64),
          {
            type: "narrative",
            text: "2023: Breece Hall, out by December. 2024: Bijan Robinson, hurt in garbage time. 2025: Jonathan Taylor, out early in week 13. Three for three.",
            supportKind: "source_supported",
            supportRefs: [ev(22, 44, 64)],
          },
        ],
      },
    ],
  },

  // ---- Chapter: The Godfather Bowl ----
  {
    id: "sp-04",
    chapterId: "ch-godfather",
    template: "chapter-opener",
    pages: [
      {
        side: "left",
        blocks: [
          { type: "heading", text: "The Godfather Bowl" },
          {
            type: "narrative",
            text: "Marcus and Priya's annual grudge match, three seasons running. Priya has never lost it. Marcus has never let it go.",
            supportKind: "source_supported",
            supportRefs: [ev(10, 12, 37, 57)],
          },
        ],
      },
      {
        side: "right",
        blocks: [
          { type: "heading", text: "An Offer He Can't Refuse" },
          {
            type: "narrative",
            text: "The name, the trash talk, and the 3-0 record all trace back to one brutal week in 2023.",
            supportKind: "source_supported",
            supportRefs: [ev(10, 13)],
          },
        ],
      },
    ],
  },
  {
    id: "sp-05",
    chapterId: "ch-godfather",
    template: "quote-grid",
    pages: [
      {
        side: "left",
        blocks: [quoteBlock(13), quoteBlock(14)],
      },
      {
        side: "right",
        blocks: [quoteBlock(37), quoteBlock(57)],
      },
    ],
  },
  {
    id: "sp-06",
    chapterId: "ch-godfather",
    template: "then-now",
    pages: [
      {
        side: "left",
        blocks: [
          { type: "heading", text: "61 Points And Still Lost" },
          {
            type: "callback",
            title: "The Loss That Never Dies",
            then: callbackMoment(13),
            now: [callbackMoment(72)],
            connectiveText:
              "Two full seasons later, the 61-point loss was still the first thing either of them brought up.",
            supportKind: "source_supported",
            verified: true,
          },
        ],
      },
      {
        side: "right",
        blocks: [
          quoteBlock(73),
          {
            type: "narrative",
            text: "Final tally after three seasons: Priya 3, Marcus 0 — and one 61-point loss that is now permanent league lore.",
            supportKind: "computed_fact",
            supportRefs: [ev(57, 72, 73)],
          },
        ],
      },
    ],
  },

  // ---- Chapter: Kessler's Krew & the Week 13 Curse ----
  {
    id: "sp-07",
    chapterId: "ch-week13",
    template: "chapter-opener",
    pages: [
      {
        side: "left",
        blocks: [
          { type: "heading", text: "Kessler's Krew & The Week 13 Curse" },
          {
            type: "narrative",
            text: "Named after Liz's dog, Kessler's Krew carried a Week 13 losing streak into the league's second season — and a prediction from Tony that would not age well.",
            supportKind: "source_supported",
            supportRefs: [ev(8, 18, 28)],
          },
        ],
      },
      {
        side: "right",
        blocks: [
          { type: "heading", text: "Named After A Very Good Dog" },
          {
            type: "narrative",
            text: "Kessler is, for the record, a dog. He does not set the lineup. Liz wanted that on the record.",
            supportKind: "literal_quote",
            supportRefs: [ev(20, 8)],
          },
        ],
      },
    ],
  },
  {
    id: "sp-08",
    chapterId: "ch-week13",
    template: "moment",
    pages: [
      {
        side: "left",
        blocks: [
          quoteBlock(18),
          {
            type: "narrative",
            text: "2023: the curse holds. 2024: Liz breaks it for the first time in franchise history.",
            supportKind: "source_supported",
            supportRefs: [ev(19, 43)],
          },
        ],
      },
      {
        side: "right",
        blocks: [quoteBlock(42), quoteBlock(43)],
      },
    ],
  },
  {
    id: "sp-09",
    chapterId: "ch-week13",
    template: "then-now",
    pages: [
      {
        side: "left",
        blocks: [
          { type: "heading", text: "Tony's Prediction" },
          {
            type: "callback",
            title: "Never Sniffs The Playoffs",
            then: callbackMoment(28),
            now: [callbackMoment(46), callbackMoment(70)],
            connectiveText:
              "Two playoff appearances and two broken week-13 curses later, the league made sure Tony would never live this down.",
            supportKind: "source_supported",
            verified: true,
          },
        ],
      },
      {
        side: "right",
        blocks: [quoteBlock(47), quoteBlock(71)],
      },
    ],
  },

  // ---- Chapter: Legends & Awards ----
  {
    id: "sp-10",
    chapterId: "ch-legends",
    template: "chapter-opener",
    pages: [
      {
        side: "left",
        blocks: [
          { type: "heading", text: "Legends & Awards" },
          {
            type: "narrative",
            text: "Three seasons of drafts, curses, and rivalries end here — with the league's least explainable dynasty and the awards nobody asked for.",
            supportKind: "interpretive",
            supportRefs: [ev(25, 66)],
          },
        ],
      },
      {
        side: "right",
        blocks: [
          { type: "heading", text: "The Waiver Wire Wizard" },
          {
            type: "narrative",
            text: "Two championships. Three different late-round nobodies. Sam has never once explained how.",
            supportKind: "source_supported",
            supportRefs: [ev(68, 25, 66)],
          },
        ],
      },
    ],
  },
  {
    id: "sp-11",
    chapterId: "ch-legends",
    template: "moment",
    pages: [
      {
        side: "left",
        blocks: [quoteBlock(6), quoteBlock(26)],
      },
      {
        side: "right",
        blocks: [quoteBlock(67), quoteBlock(69)],
      },
    ],
  },
  {
    id: "sp-12",
    chapterId: "ch-legends",
    template: "superlatives",
    pages: [
      {
        side: "left",
        blocks: [
          { type: "heading", text: "League Superlatives" },
          {
            type: "superlative",
            title: "Most Likely to Rage Quit",
            winnerIds: ["marcus"],
            rationale:
              "Threatened to mute the chat after Godfather Bowl losses three years running, and followed through twice.",
            supportKind: "source_supported",
            evidence: [ev(16, 15), ev(40, 39)],
          },
          {
            type: "superlative",
            title: "Best Trash Talk",
            winnerIds: ["priya"],
            rationale:
              "Turned one Week 5 blowout into a running bit that lasted three seasons and counting.",
            supportKind: "source_supported",
            evidence: [ev(13), ev(57)],
          },
        ],
      },
      {
        side: "right",
        blocks: [
          {
            type: "superlative",
            title: "Waiver Wire MVP",
            winnerIds: ["sam"],
            rationale: "Two championships on late-round picks nobody else wanted, three seasons running.",
            supportKind: "source_supported",
            evidence: [ev(25), ev(66)],
          },
          {
            type: "superlative",
            title: "Boldest (Wrong) Prediction",
            winnerIds: ["tony"],
            rationale:
              "Predicted Liz would never make the playoffs. She made it two years running and broke the week 13 curse twice.",
            supportKind: "source_supported",
            evidence: [ev(28), ev(70)],
          },
        ],
      },
    ],
  },
];

const chapters = [
  { id: "ch-draft", title: "The Draft & The Curse", spreadIds: ["sp-01", "sp-02", "sp-03"] },
  { id: "ch-godfather", title: "The Godfather Bowl", spreadIds: ["sp-04", "sp-05", "sp-06"] },
  { id: "ch-week13", title: "Kessler's Krew & The Week 13 Curse", spreadIds: ["sp-07", "sp-08", "sp-09"] },
  { id: "ch-legends", title: "Legends & Awards", spreadIds: ["sp-10", "sp-11", "sp-12"] },
];

const book: BookDocument = {
  schemaVersion: 1,
  source: {
    digest: "fixture:dynasty-degenerates-v1",
    messageCount: parsed.messageCount,
    dateRange: parsed.dateRange,
  },
  metadata: {
    title: "Dynasty Degenerates",
    subtitle: "Three Seasons of Curses, Trash Talk, and One Waiver Wire Wizard",
    locale: "en-US",
  },
  printPreset: { ...PRINT_PRESET },
  people,
  chapters,
  spreads,
};

const result = BookDocumentSchema.safeParse(book);
if (!result.success) {
  console.error(JSON.stringify(result.error.format(), null, 2));
  process.exit(1);
}

writeFileSync(
  new URL("../src/fixtures/fantasy-football/book.json", import.meta.url),
  JSON.stringify(result.data, null, 2) + "\n"
);
console.log(`OK: ${spreads.length} spreads, ${chapters.length} chapters, schema-valid.`);
