import { StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Block } from "../../contracts";
import { PDF_COLORS, PDF_FONTS } from "./palette";
import { displayNameFor, displayNamesFor, formatTimestamp, type PeopleMap } from "./format";

/**
 * A distinct StyleSheet-based visual treatment per block `type`. react-pdf has no concept of
 * Tailwind/CSS cascade, so every value here is explicit — there is no shared stylesheet with the
 * web app, only a shared color intent (see palette.ts).
 */
const styles = StyleSheet.create({
  // heading
  headingWrap: {
    marginBottom: 14,
  },
  headingText: {
    fontFamily: PDF_FONTS.heading,
    fontSize: 22,
    color: PDF_COLORS.ink,
    marginBottom: 6,
  },
  headingRule: {
    width: 48,
    height: 3,
    backgroundColor: PDF_COLORS.accent,
    borderRadius: 1.5,
  },

  // narrative
  narrativeText: {
    fontFamily: PDF_FONTS.bodySerif,
    fontSize: 11.5,
    lineHeight: 1.5,
    color: PDF_COLORS.ink,
    marginBottom: 12,
  },

  // quote
  quoteCard: {
    marginBottom: 12,
    paddingLeft: 12,
    paddingVertical: 4,
    borderLeftWidth: 2.5,
    borderLeftColor: PDF_COLORS.accent,
  },
  quoteText: {
    fontFamily: PDF_FONTS.bodySerifItalic,
    fontSize: 12,
    lineHeight: 1.45,
    color: PDF_COLORS.ink,
    marginBottom: 4,
  },
  quoteAttribution: {
    fontFamily: PDF_FONTS.label,
    fontSize: 8,
    color: PDF_COLORS.inkMuted,
    textTransform: "uppercase",
  },

  // callback ("then" / "now" is the flagship distinguishing treatment)
  callbackWrap: {
    marginBottom: 14,
  },
  callbackTitle: {
    fontFamily: PDF_FONTS.heading,
    fontSize: 13,
    color: PDF_COLORS.accent,
    marginBottom: 8,
    textTransform: "uppercase",
  },
  momentCard: {
    borderRadius: 4,
    borderWidth: 1,
    padding: 10,
    marginBottom: 6,
  },
  thenCard: {
    backgroundColor: PDF_COLORS.cardBg,
    borderColor: PDF_COLORS.border,
  },
  nowCard: {
    backgroundColor: PDF_COLORS.accentSoft,
    borderColor: PDF_COLORS.accent,
  },
  momentLabel: {
    fontFamily: PDF_FONTS.label,
    fontSize: 8,
    letterSpacing: 1,
    color: PDF_COLORS.inkMuted,
    marginBottom: 4,
    textTransform: "uppercase",
  },
  momentQuote: {
    fontFamily: PDF_FONTS.bodySerifItalic,
    fontSize: 10.5,
    lineHeight: 1.4,
    color: PDF_COLORS.ink,
    marginBottom: 4,
  },
  momentMeta: {
    fontFamily: PDF_FONTS.bodySerif,
    fontSize: 8,
    color: PDF_COLORS.inkMuted,
  },
  callbackDivider: {
    alignItems: "center",
    marginVertical: 4,
  },
  callbackDividerText: {
    fontFamily: PDF_FONTS.label,
    fontSize: 9,
    color: PDF_COLORS.accent,
  },
  callbackConnective: {
    fontFamily: PDF_FONTS.bodySerifItalic,
    fontSize: 9.5,
    lineHeight: 1.4,
    color: PDF_COLORS.inkMuted,
    marginBottom: 6,
  },

  // superlative
  superlativeWrap: {
    marginBottom: 14,
    padding: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: PDF_COLORS.border,
    backgroundColor: PDF_COLORS.cardBg,
  },
  superlativeTitle: {
    fontFamily: PDF_FONTS.heading,
    fontSize: 13,
    color: PDF_COLORS.accent,
    marginBottom: 4,
  },
  superlativeWinners: {
    fontFamily: PDF_FONTS.bodySerifBold,
    fontSize: 11,
    color: PDF_COLORS.ink,
    marginBottom: 4,
  },
  superlativeRationale: {
    fontFamily: PDF_FONTS.bodySerif,
    fontSize: 10,
    lineHeight: 1.4,
    color: PDF_COLORS.inkMuted,
  },
});

function HeadingBlockView({ block }: { block: Extract<Block, { type: "heading" }> }) {
  return (
    <View style={styles.headingWrap}>
      <Text style={styles.headingText}>{block.text}</Text>
      <View style={styles.headingRule} />
    </View>
  );
}

function NarrativeBlockView({ block }: { block: Extract<Block, { type: "narrative" }> }) {
  return <Text style={styles.narrativeText}>{block.text}</Text>;
}

function QuoteBlockView({
  block,
  people,
}: {
  block: Extract<Block, { type: "quote" }>;
  people: PeopleMap;
}) {
  return (
    <View style={styles.quoteCard}>
      <Text style={styles.quoteText}>&#8220;{block.text}&#8221;</Text>
      <Text style={styles.quoteAttribution}>
        {displayNameFor(people, block.speakerId)} &middot; {formatTimestamp(block.timestamp)}
      </Text>
    </View>
  );
}

/** Callback blocks are the flagship "then vs. now" feature — visually distinct stacked cards. */
function CallbackBlockView({
  block,
  people,
}: {
  block: Extract<Block, { type: "callback" }>;
  people: PeopleMap;
}) {
  return (
    <View style={styles.callbackWrap}>
      <Text style={styles.callbackTitle}>{block.title}</Text>

      <View style={[styles.momentCard, styles.thenCard]}>
        <Text style={styles.momentLabel}>Then</Text>
        <Text style={styles.momentQuote}>&#8220;{block.then.quote}&#8221;</Text>
        <Text style={styles.momentMeta}>
          {displayNameFor(people, block.then.speakerId)} &middot;{" "}
          {formatTimestamp(block.then.timestamp)}
        </Text>
      </View>

      <View style={styles.callbackDivider}>
        <Text style={styles.callbackDividerText}>&#8595; NOW &#8595;</Text>
      </View>

      <Text style={styles.callbackConnective}>{block.connectiveText}</Text>

      {block.now.map((moment, i) => (
        <View key={i} style={[styles.momentCard, styles.nowCard]}>
          <Text style={styles.momentLabel}>Now</Text>
          <Text style={styles.momentQuote}>&#8220;{moment.quote}&#8221;</Text>
          <Text style={styles.momentMeta}>
            {displayNameFor(people, moment.speakerId)} &middot; {formatTimestamp(moment.timestamp)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function SuperlativeBlockView({
  block,
  people,
}: {
  block: Extract<Block, { type: "superlative" }>;
  people: PeopleMap;
}) {
  return (
    <View style={styles.superlativeWrap}>
      <Text style={styles.superlativeTitle}>{block.title}</Text>
      <Text style={styles.superlativeWinners}>{displayNamesFor(people, block.winnerIds)}</Text>
      <Text style={styles.superlativeRationale}>{block.rationale}</Text>
    </View>
  );
}

/** Dispatches a single Block to its type-specific visual treatment. */
export function BlockView({ block, people }: { block: Block; people: PeopleMap }) {
  switch (block.type) {
    case "heading":
      return <HeadingBlockView block={block} />;
    case "narrative":
      return <NarrativeBlockView block={block} />;
    case "quote":
      return <QuoteBlockView block={block} people={people} />;
    case "callback":
      return <CallbackBlockView block={block} people={people} />;
    case "superlative":
      return <SuperlativeBlockView block={block} people={people} />;
  }
}
