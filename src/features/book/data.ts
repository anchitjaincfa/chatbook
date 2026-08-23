import {
  BookDocumentSchema,
  ParsedChatSchema,
  type BookDocument,
  type Message,
  type ParsedChat,
  type Person,
} from "@/contracts";
import bookJson from "@/fixtures/fantasy-football/book.json";
import messagesJson from "@/fixtures/fantasy-football/messages.json";

/**
 * The flagship sample book is a pre-generated static fixture — no pipeline run, no API calls.
 * It's still re-validated through the frozen Zod contracts on load so the sample page can never
 * silently drift from the shapes the real pipeline produces.
 */
export const sampleBook: BookDocument = BookDocumentSchema.parse(bookJson);
export const sampleChat: ParsedChat = ParsedChatSchema.parse(messagesJson);

export const messageById: ReadonlyMap<string, Message> = new Map(
  sampleChat.messages.map((m) => [m.id, m])
);

export const personById: ReadonlyMap<string, Person> = new Map(
  sampleBook.people.map((p) => [p.id, p])
);

export function displayNameFor(speakerId: string): string {
  return personById.get(speakerId)?.displayName ?? speakerId;
}

export function chapterTitleFor(spreadId: string): string | undefined {
  const chapter = sampleBook.chapters.find((c) => c.spreadIds.includes(spreadId));
  return chapter?.title;
}

export function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
