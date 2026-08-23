import type { Message } from "../../contracts/messages";
import type { Cluster, Occurrence } from "../../contracts/pipeline";

export interface SourceWindow {
  clusterId: string;
  messages: Message[];
}

/**
 * Builds the source message windows `/api/verify` needs to check a cluster's claimed "then" vs
 * "now" moments against the original text. A cluster only references occurrence IDs
 * (earliestOccurrenceId / laterOccurrenceIds) -- the actual claimed message IDs live on those
 * occurrences' `evidenceMessageIds` -- so this resolves cluster -> occurrence -> evidence message
 * IDs, then takes a small chronological window (by `Message.index`) around each one from the
 * already-parsed local `ParsedChat.messages`.
 *
 * Clusters whose referenced occurrences can't be found, or that resolve to zero messages, are
 * dropped rather than sent with an empty `messages` array -- `VerifyRequestSchema` requires at
 * least one message per window.
 */
export function buildSourceWindows(
  clusters: Cluster[],
  occurrences: Occurrence[],
  allMessages: Message[],
  windowRadius = 2
): SourceWindow[] {
  const occurrenceById = new Map(occurrences.map((o) => [o.id, o] as const));
  const messageIndexById = new Map(allMessages.map((m, i) => [m.id, i] as const));

  function windowAround(messageId: string): Message[] {
    const idx = messageIndexById.get(messageId);
    if (idx === undefined) return [];
    const start = Math.max(0, idx - windowRadius);
    const end = Math.min(allMessages.length, idx + windowRadius + 1);
    return allMessages.slice(start, end);
  }

  const windows: SourceWindow[] = [];

  for (const cluster of clusters) {
    const claimedMessageIds = new Set<string>();

    const earliest = occurrenceById.get(cluster.earliestOccurrenceId);
    earliest?.evidenceMessageIds.forEach((id) => claimedMessageIds.add(id));

    for (const laterId of cluster.laterOccurrenceIds) {
      const later = occurrenceById.get(laterId);
      later?.evidenceMessageIds.forEach((id) => claimedMessageIds.add(id));
    }

    const seen = new Set<string>();
    const messages: Message[] = [];
    for (const id of claimedMessageIds) {
      for (const m of windowAround(id)) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          messages.push(m);
        }
      }
    }
    messages.sort((a, b) => a.index - b.index);

    if (messages.length > 0) {
      windows.push({ clusterId: cluster.id, messages });
    }
  }

  return windows;
}
