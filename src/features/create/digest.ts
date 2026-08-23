import type { ParsedChat } from "../../contracts/messages";

/**
 * A short, deterministic content fingerprint for a parsed chat, used as `BookDocument.source.digest`
 * for a freshly-composed book. Not cryptographically strong, and not a duplicate of
 * `stableMessageId`'s per-message hash (that one isn't exported as a standalone string-hash
 * utility) -- just enough to say "this book came from this export" without hashing the full text.
 */
export function digestParsedChat(chat: ParsedChat): string {
  const input = `${chat.source}|${chat.messageCount}|${chat.dateRange[0]}|${chat.dateRange[1]}|${chat.participants.join(",")}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
