import type { Message } from "../../contracts/messages";
import type { Cluster, Occurrence } from "../../contracts/pipeline";

export interface SourceWindow {
  clusterId: string;
  thenMessages: Message[];
  nowMessages: Message[];
}

/**
 * Builds the source message windows `/api/verify` needs to check a cluster's claimed "then" vs
 * "now" moments against the original text. A cluster only references occurrence IDs
 * (earliestOccurrenceId / laterOccurrenceIds) -- the actual claimed message IDs live on those
 * occurrences' `evidenceMessageIds` -- so this resolves cluster -> occurrence -> evidence message
 * IDs, then takes a small chronological window (by `Message.index`) around each one from the
 * already-parsed local `ParsedChat.messages`. thenMessages/nowMessages are kept separate (matching
 * VerifyRequestSchema) so the verify stage can check the model's "then" vs "now" citations
 * independently instead of against one collapsed window.
 *
 * Clusters whose referenced occurrences can't be found, or that resolve to zero messages on either
 * side, are dropped rather than sent with an empty array -- `VerifyRequestSchema` requires at least
 * one message per side.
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

  function windowsFor(messageIds: Set<string>): Message[] {
    const seen = new Set<string>();
    const messages: Message[] = [];
    for (const id of messageIds) {
      for (const m of windowAround(id)) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          messages.push(m);
        }
      }
    }
    messages.sort((a, b) => a.index - b.index);
    return messages;
  }

  const windows: SourceWindow[] = [];

  for (const cluster of clusters) {
    const thenIds = new Set<string>();
    const nowIds = new Set<string>();

    const earliest = occurrenceById.get(cluster.earliestOccurrenceId);
    earliest?.evidenceMessageIds.forEach((id) => thenIds.add(id));

    for (const laterId of cluster.laterOccurrenceIds) {
      const later = occurrenceById.get(laterId);
      later?.evidenceMessageIds.forEach((id) => nowIds.add(id));
    }

    const thenMessages = windowsFor(thenIds);
    const nowMessages = windowsFor(nowIds);

    if (thenMessages.length > 0 && nowMessages.length > 0) {
      windows.push({ clusterId: cluster.id, thenMessages, nowMessages });
    }
  }

  return windows;
}
