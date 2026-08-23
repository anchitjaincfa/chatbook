import { format, parseISO } from "date-fns";

/** People lookup used to resolve speakerId/winnerIds to display names inside PDF blocks. */
export type PeopleMap = Record<string, string>;

export function buildPeopleMap(people: { id: string; displayName: string }[]): PeopleMap {
  const map: PeopleMap = {};
  for (const person of people) map[person.id] = person.displayName;
  return map;
}

export function displayNameFor(people: PeopleMap, id: string): string {
  return people[id] ?? id;
}

export function displayNamesFor(people: PeopleMap, ids: string[]): string {
  return ids.map((id) => displayNameFor(people, id)).join(", ");
}

/** Best-effort human date formatting; falls back to the raw ISO string if parsing fails. */
export function formatTimestamp(timestampIso: string): string {
  try {
    return format(parseISO(timestampIso), "MMM d, yyyy");
  } catch {
    return timestampIso;
  }
}
