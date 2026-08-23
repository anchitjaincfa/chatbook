/**
 * Generates src/fixtures/fantasy-football/messages.json (a ParsedChat) from a hand-authored raw
 * timeline. Run once, by hand, whenever the raw timeline below changes:
 *   npx tsx scripts/gen-fixture.ts
 * The point is to get deterministic, correctly-computed stableMessageId values instead of guessing
 * hashes by hand when authoring book.json.
 */
import { writeFileSync } from "node:fs";
import { stableMessageId } from "../src/contracts/messages";
import type { Message, ParsedChat, AttachmentMarker } from "../src/contracts/messages";

type Raw = { ts: string; sender: string; text: string; media?: AttachmentMarker; system?: boolean };

const PARTICIPANTS = ["Jake", "Marcus", "Priya", "Dev", "Sam", "Liz", "Tony", "Nina"];

// A hand-authored 3-season "Dynasty Degenerates" fantasy football league group chat, WhatsApp
// style, designed so every callback/superlative referenced in book.json is genuinely present and
// checkable in the raw text below (no fixture content the book merely asserts without evidence).
const raw: Raw[] = [
  // ===== 2023 season =====
  { ts: "2023-08-20T14:02:00Z", sender: "Jake", text: "League is open. Draft is Sept 2, 7pm. Don't be late this year Marcus." },
  { ts: "2023-08-20T14:03:11Z", sender: "Marcus", text: "I was 4 minutes late ONE time and you've never let it go" },
  { ts: "2023-08-20T14:03:40Z", sender: "Jake", text: "4 minutes is how Priya snaked your kicker in 2021. Never forget." },
  { ts: "2023-09-02T23:10:00Z", sender: "Dev", text: "Just drafted Breece Hall round 1. This is the year. I can feel it." },
  { ts: "2023-09-02T23:10:40Z", sender: "Tony", text: "Dev says this literally every year" },
  { ts: "2023-09-02T23:11:02Z", sender: "Dev", text: "This time it's different Tony. Round 1 pick is bulletproof." },
  { ts: "2023-09-02T23:41:15Z", sender: "Sam", text: "Nobody wanted my round 9 flyer on a backup RB, your loss" },
  { ts: "2023-09-02T23:41:50Z", sender: "Nina", text: "Sam always finds someone nobody's heard of and it always works out somehow" },
  { ts: "2023-09-03T00:05:00Z", sender: "Liz", text: "Team name is official: 'Kessler's Krew.' Named after my dog. He's a good boy." },
  { ts: "2023-09-03T00:05:44Z", sender: "Jake", text: "Kessler better cover the spread better than you did last year Liz" },
  { ts: "2023-10-05T20:14:00Z", sender: "Priya", text: "Marcus I am going to end your season this Sunday. Godfather Bowl round 1." },
  { ts: "2023-10-05T20:14:22Z", sender: "Marcus", text: "'Godfather Bowl' lmao since when" },
  { ts: "2023-10-05T20:14:50Z", sender: "Priya", text: "Since I make you an offer you can't refuse every single week. Godfather Bowl. It's happening now." },
  { ts: "2023-10-08T22:31:00Z", sender: "Priya", text: "GODFATHER BOWL W. Marcus you scored 61 points and still lost, incredible" },
  { ts: "2023-10-08T22:31:40Z", sender: "Marcus", text: "61 POINTS. SIXTY ONE. and I lose. this league is rigged" },
  { ts: "2023-10-08T22:32:10Z", sender: "Nina", text: "Marcus rage quitting the group chat in 3, 2, 1" },
  { ts: "2023-10-08T22:33:00Z", sender: "Marcus", text: "I'm not rage quitting I'm simply muting this chat for a week" },
  { ts: "2023-10-08T22:33:30Z", sender: "Tony", text: "that IS rage quitting Marcus" },
  { ts: "2023-11-30T19:00:00Z", sender: "Liz", text: "Week 13 again. Kessler's Krew has never won week 13. Not once in franchise history." },
  { ts: "2023-12-03T21:45:00Z", sender: "Jake", text: "Liz lost week 13 again. The Kessler Curse lives" },
  { ts: "2023-12-03T21:45:30Z", sender: "Liz", text: "Kessler is a dog Jake he does not control my bench decisions" },
  { ts: "2023-12-03T21:46:00Z", sender: "Dev", text: "the curse is real, respect it" },
  { ts: "2023-12-15T18:20:00Z", sender: "Dev", text: "Breece Hall done for the season. There goes the year. AGAIN." },
  { ts: "2023-12-15T18:20:40Z", sender: "Tony", text: "Dev's round 1 pick betraying him for the third straight year is basically a league tradition at this point" },
  { ts: "2023-12-15T18:21:10Z", sender: "Dev", text: "one day my round 1 guy survives a full season and none of you are ready for it" },
  { ts: "2024-01-04T22:00:00Z", sender: "Sam", text: "Championship W!! Told you the round 9 nobody-flyer strategy works" },
  { ts: "2024-01-04T22:00:30Z", sender: "Nina", text: "Sam wins it with a guy half the league had never heard of in September. Waiver Wire Wizard behavior" },
  { ts: "2024-01-04T22:01:00Z", sender: "Sam", text: "Waiver Wire Wizard, I'm keeping that" },
  { ts: "2024-01-04T22:02:00Z", sender: "Tony", text: "for the record: I predict Liz finishes dead last again next year and never sniffs the playoffs. book it." },
  { ts: "2024-01-04T22:02:40Z", sender: "Liz", text: "noted Tony. noted." },

  // ===== 2024 season =====
  { ts: "2024-08-18T15:00:00Z", sender: "Jake", text: "Season 2 draft, Sept 1, same time. Marcus if you're late again I'm auto-drafting for you." },
  { ts: "2024-09-01T22:50:00Z", sender: "Marcus", text: "on time this year, happy? Priya I'm coming for you in the Godfather Bowl rematch" },
  { ts: "2024-09-01T22:50:30Z", sender: "Priya", text: "bring it. Godfather Bowl 2 is going to be even worse for you" },
  { ts: "2024-09-01T23:20:00Z", sender: "Dev", text: "Round 1 this year: Bijan Robinson. New year, new bulletproof round 1 pick." },
  { ts: "2024-09-01T23:20:30Z", sender: "Tony", text: "bulletproof, sure Dev" },
  { ts: "2024-09-01T23:41:00Z", sender: "Sam", text: "round 8 flyer this year on some rookie nobody's talking about. Waiver Wire Wizard defends the throne" },
  { ts: "2024-10-13T20:00:00Z", sender: "Marcus", text: "GODFATHER BOWL 2. Priya I am not losing this one" },
  { ts: "2024-10-13T22:40:00Z", sender: "Priya", text: "Godfather Bowl 2: Priya wins again. Marcus I really do make you offers you can't refuse" },
  { ts: "2024-10-13T22:40:30Z", sender: "Marcus", text: "I HATE the Godfather Bowl. I hate that it's 0-2." },
  { ts: "2024-10-13T22:41:00Z", sender: "Nina", text: "muting incoming" },
  { ts: "2024-10-13T22:41:20Z", sender: "Marcus", text: "not rage quitting, just need a week" },
  { ts: "2024-11-28T19:30:00Z", sender: "Liz", text: "week 13 again. Kessler's Krew vs the curse, round 2" },
  { ts: "2024-12-01T21:00:00Z", sender: "Liz", text: "WON WEEK 13. the curse is DEAD. Kessler avenged" },
  { ts: "2024-12-01T21:00:40Z", sender: "Jake", text: "Liz breaks the week 13 curse in year 2. historic" },
  { ts: "2024-12-01T21:01:10Z", sender: "Dev", text: "meanwhile Bijan just tweaked his knee in garbage time. round 1 curse strikes again" },
  { ts: "2024-12-01T21:01:40Z", sender: "Tony", text: "two years running, Dev's round 1 pick can't make it to January" },
  { ts: "2025-01-02T22:15:00Z", sender: "Nina", text: "Liz just clinched a playoff spot. Tony, remember your prediction from last January?" },
  { ts: "2025-01-02T22:15:30Z", sender: "Tony", text: "...I said she'd never sniff the playoffs. she's currently sniffing the playoffs" },
  { ts: "2025-01-02T22:16:00Z", sender: "Liz", text: "screenshotting this for later Tony" },
  { ts: "2025-01-09T23:50:00Z", sender: "Sam", text: "runner-up this year, the wizard's throne is safe but not the crown. next year" },

  // ===== 2025 season =====
  { ts: "2025-08-24T16:00:00Z", sender: "Jake", text: "Season 3, draft Aug 31. Marcus, on time or auto-draft, no more warnings" },
  { ts: "2025-08-31T22:00:00Z", sender: "Marcus", text: "on time again. Priya, Godfather Bowl 3 is coming and I am DUE" },
  { ts: "2025-08-31T22:00:30Z", sender: "Priya", text: "you say that every year and every year I make you an offer you can't refuse" },
  { ts: "2025-08-31T22:30:00Z", sender: "Dev", text: "round 1: Jonathan Taylor. THIS is the bulletproof one. I mean it this time" },
  { ts: "2025-08-31T22:30:40Z", sender: "Tony", text: "Dev's round 1 curse is 0 for 2, curious to see if 3-for-3 happens" },
  { ts: "2025-08-31T22:50:00Z", sender: "Sam", text: "waiver wire wizard's round 7 pick this year: an absolute nobody. you'll see" },
  { ts: "2025-10-12T20:10:00Z", sender: "Marcus", text: "GODFATHER BOWL 3. today's the day Priya" },
  { ts: "2025-10-12T22:35:00Z", sender: "Priya", text: "Godfather Bowl 3: Priya wins. 3-0 all time. an offer he can never refuse, apparently" },
  { ts: "2025-10-12T22:35:30Z", sender: "Marcus", text: "THREE STRAIGHT YEARS. I am cursed against this woman specifically" },
  { ts: "2025-10-12T22:36:00Z", sender: "Nina", text: "here comes the mute" },
  { ts: "2025-10-12T22:36:30Z", sender: "Marcus", text: "I'm not muting. I'm ascending past anger. new level of acceptance." },
  { ts: "2025-10-12T22:37:00Z", sender: "Marcus", text: "ok I muted it for two days. sue me." },
  { ts: "2025-11-27T18:45:00Z", sender: "Liz", text: "week 13, year 3. Kessler's Krew has won this exactly once. today we make it twice" },
  { ts: "2025-11-30T21:20:00Z", sender: "Jake", text: "Liz wins week 13 again. Kessler's Krew, 2 for 3 on the week that used to haunt them" },
  { ts: "2025-11-30T21:20:40Z", sender: "Dev", text: "meanwhile Jonathan Taylor left today's game early. round 1 curse: 3 for 3. I need to stop picking RBs round 1" },
  { ts: "2025-11-30T21:21:10Z", sender: "Tony", text: "Dev's round 1 pick has now failed him three seasons in a row. this is officially a pattern" },
  { ts: "2025-12-28T23:00:00Z", sender: "Nina", text: "Sam just won the championship AGAIN with that round 7 nobody. that's TWO titles on late-round nobodies" },
  { ts: "2025-12-28T23:00:40Z", sender: "Sam", text: "waiver wire wizard reclaims the throne. told you in August, nobody listens to me in August and it always costs you" },
  { ts: "2025-12-28T23:01:10Z", sender: "Jake", text: "three seasons, three different late-round nobodies, two championships. Sam explain your gift" },
  { ts: "2025-12-28T23:01:40Z", sender: "Sam", text: "I don't explain the gift. I just use it." },
  { ts: "2025-12-28T23:05:00Z", sender: "Liz", text: "also for the record: Tony predicted in Jan 2024 I'd never make the playoffs. I made the playoffs both of the last two years and Kessler's Krew broke the week 13 curse twice. how's that prediction aging Tony" },
  { ts: "2025-12-28T23:05:30Z", sender: "Tony", text: "poorly. it's aging extremely poorly. I'll never predict anything about Kessler's Krew again" },
  { ts: "2025-12-28T23:06:00Z", sender: "Marcus", text: "meanwhile I'm 0-3 lifetime in the Godfather Bowl and Priya still hasn't let me forget the 61-point loss from season 1" },
  { ts: "2025-12-28T23:06:30Z", sender: "Priya", text: "never will. 61 points and a loss is forever content" },
];

const messages: Message[] = raw.map((r, index) => ({
  id: stableMessageId(index, r.ts, r.sender, r.text),
  index,
  timestamp: r.ts,
  sender: r.sender,
  text: r.text,
  attachmentMarkers: r.media ? [r.media] : [],
  isSystemMessage: !!r.system,
}));

const parsed: ParsedChat = {
  source: "whatsapp-txt",
  participants: PARTICIPANTS,
  dateRange: [messages[0].timestamp, messages[messages.length - 1].timestamp],
  messageCount: messages.length,
  mediaCount: messages.filter((m) => m.attachmentMarkers.length > 0).length,
  parsingWarnings: [],
  messages,
};

writeFileSync(
  new URL("../src/fixtures/fantasy-football/messages.json", import.meta.url),
  JSON.stringify(parsed, null, 2) + "\n"
);

// Print a lookup table (text snippet -> id) to make book.json authoring straightforward.
for (const m of messages) {
  console.log(`${m.id}\t${m.sender}\t${m.text.slice(0, 70)}`);
}
