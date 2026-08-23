/**
 * Stage 3: group occurrences (across all chunks) into `Cluster` hypotheses -- >=2 occurrences of
 * the same recurring motif. Core matching is deterministic normalization + fuzzy string matching
 * (fast-fuzzy) on motif/alias text -- no vector DB, no embeddings, no model call required. A
 * supplementary model call (`mergeBorderlineClusters`) can merge borderline fuzzy matches the
 * deterministic pass left separate, but the deterministic pass alone is fully unit-testable.
 */

import { fuzzy } from "fast-fuzzy";
import { z } from "zod";
import { ClusterSchema, type Cluster, type Occurrence } from "../../contracts/pipeline";
import { REASONING_MODEL, generateStructured, type UsageTally } from "./model-client";

export const DEFAULT_FUZZY_THRESHOLD = 0.72;

/** Lowercase, trim, strip punctuation, collapse internal whitespace -- for stable motif/alias comparison. */
export function normalizeMotifText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip diacritics
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** All comparable text variants for one occurrence: normalized motif + normalized aliases. */
function comparableTexts(occ: Occurrence): string[] {
  const texts = [occ.motif, ...occ.aliases].map(normalizeMotifText).filter((t) => t.length > 0);
  return Array.from(new Set(texts));
}

/**
 * Best fuzzy similarity score (0..1) between any comparable text of `a` and any comparable text of
 * `b`. Exact-equal normalized strings score 1. Pure and deterministic.
 */
export function motifSimilarity(a: Occurrence, b: Occurrence): number {
  const aTexts = comparableTexts(a);
  const bTexts = comparableTexts(b);
  let best = 0;
  for (const at of aTexts) {
    for (const bt of bTexts) {
      if (at === bt) return 1;
      const score = fuzzy(at, bt, { ignoreCase: true, normalizeWhitespace: true });
      if (score > best) best = score;
    }
  }
  return best;
}

/** Simple union-find / disjoint-set for grouping occurrence indices into connected components. */
class UnionFind {
  private parent: number[];
  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
  }
  find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]];
      x = this.parent[x];
    }
    return x;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[Math.max(ra, rb)] = Math.min(ra, rb);
  }
}

export interface ClusterOccurrencesOptions {
  /** Fuzzy similarity threshold (0..1) above which two occurrences are considered the same motif. Default 0.72. */
  threshold?: number;
}

function earliestTimestamp(occ: Occurrence): string {
  return occ.timestampRange[0];
}

/** Picks a representative raw motif label for a cluster: the most frequent normalized motif's most common raw form. */
function representativeMotif(members: Occurrence[]): string {
  const counts = new Map<string, { raw: string; count: number }>();
  for (const occ of members) {
    const norm = normalizeMotifText(occ.motif);
    const entry = counts.get(norm);
    if (entry) {
      entry.count++;
    } else {
      counts.set(norm, { raw: occ.motif, count: 1 });
    }
  }
  let best: { raw: string; count: number } | undefined;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count || (entry.count === best.count && entry.raw < best.raw)) {
      best = entry;
    }
  }
  return best?.raw ?? members[0].motif;
}

/** Deterministic id for a cluster, derived from its sorted member occurrence ids -- stable across runs. */
function clusterId(memberIds: string[]): string {
  const sorted = [...memberIds].sort();
  let hash = 0x811c9dc5;
  const input = sorted.join("|");
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `cl_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Groups occurrences into cluster hypotheses using deterministic normalization + fuzzy text
 * matching on motif/alias text. Occurrences whose component has fewer than 2 members are dropped
 * (a cluster requires >=2 occurrences per contracts/pipeline.ts). Pure and deterministic --
 * fully unit-testable without a model call.
 */
export function clusterOccurrences(occurrences: Occurrence[], options: ClusterOccurrencesOptions = {}): Cluster[] {
  const threshold = options.threshold ?? DEFAULT_FUZZY_THRESHOLD;
  // Sort by id first so pairwise iteration order (and therefore union-find merge order) is
  // deterministic regardless of the input array's original order.
  const sorted = [...occurrences].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const uf = new UnionFind(sorted.length);
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      if (motifSimilarity(sorted[i], sorted[j]) >= threshold) {
        uf.union(i, j);
      }
    }
  }

  const groups = new Map<number, number[]>();
  for (let i = 0; i < sorted.length; i++) {
    const root = uf.find(i);
    const arr = groups.get(root);
    if (arr) arr.push(i);
    else groups.set(root, [i]);
  }

  const clusters: Cluster[] = [];
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    const members = indices.map((i) => sorted[i]).sort((a, b) => (earliestTimestamp(a) < earliestTimestamp(b) ? -1 : earliestTimestamp(a) > earliestTimestamp(b) ? 1 : a.id < b.id ? -1 : 1));

    const earliest = members[0];
    const later = members.slice(1);

    const cluster: Cluster = {
      id: clusterId(members.map((m) => m.id)),
      motif: representativeMotif(members),
      occurrenceIds: members.map((m) => m.id),
      earliestOccurrenceId: earliest.id,
      laterOccurrenceIds: later.map((m) => m.id),
    };
    clusters.push(ClusterSchema.parse(cluster));
  }

  // Deterministic output order: by earliest occurrence's timestamp.
  clusters.sort((a, b) => {
    const ao = occurrences.find((o) => o.id === a.earliestOccurrenceId);
    const bo = occurrences.find((o) => o.id === b.earliestOccurrenceId);
    const at = ao ? earliestTimestamp(ao) : "";
    const bt = bo ? earliestTimestamp(bo) : "";
    return at < bt ? -1 : at > bt ? 1 : a.id < b.id ? -1 : 1;
  });

  return clusters;
}

// ---- Supplementary model-assisted merge step (optional; requires a live model call) ----

const MergeSuggestionSchema = z.object({
  mergeGroups: z.array(z.array(z.string().min(1)).min(2)).default([]),
});

const MERGE_SYSTEM_PROMPT = `You review a list of "motif" cluster hypotheses extracted from a group chat. Each was formed by
fuzzy text matching and may have missed borderline matches (paraphrased motifs, nicknames that
don't share substring overlap, etc). Given the list of cluster ids and their motif text +
occurrence summaries, suggest which cluster ids should be MERGED because they clearly refer to the
exact same recurring joke/rivalry/motif, even though the text differs. Only suggest a merge when
you are confident -- when in doubt, do not merge. Return groups of cluster ids that should become
one cluster; omit any cluster you would leave alone.`;

export interface MergeBorderlineClustersResult {
  clusters: Cluster[];
  usage: UsageTally;
}

/**
 * Optional supplementary pass: asks the (stronger) reasoning model whether any of the deterministic
 * clusters should be merged, then mechanically merges the suggested groups. Never invents new
 * occurrence membership -- only unions existing clusters' member lists. Requires a live model call;
 * NOT required for `clusterOccurrences` itself to be correct or testable.
 */
export async function mergeBorderlineClusters(clusters: Cluster[], occurrencesById: Map<string, Occurrence>): Promise<MergeBorderlineClustersResult> {
  if (clusters.length < 2) {
    return { clusters, usage: { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 } };
  }

  const summary = clusters
    .map((c) => {
      const occs = c.occurrenceIds.map((id) => occurrencesById.get(id)).filter((o): o is Occurrence => Boolean(o));
      const summaries = occs.slice(0, 3).map((o) => o.neutralSummary).join(" | ");
      return `[${c.id}] motif="${c.motif}" summaries: ${summaries}`;
    })
    .join("\n");

  const { object, usage } = await generateStructured({
    stage: "cluster-merge",
    model: REASONING_MODEL,
    schema: MergeSuggestionSchema,
    system: MERGE_SYSTEM_PROMPT,
    prompt: `Cluster hypotheses:\n${summary}`,
  });

  const parsed = MergeSuggestionSchema.parse(object);
  const merged = applyMergeGroups(clusters, parsed.mergeGroups, occurrencesById);
  return { clusters: merged, usage };
}

/**
 * Pure: mechanically applies model-suggested merge groups (lists of cluster ids to union) to a
 * cluster list. `occurrencesById` (optional) is used to pick the true earliest-by-timestamp
 * occurrence when clusters merge; without it, falls back to id-sort (still deterministic, just not
 * timestamp-accurate).
 */
export function applyMergeGroups(clusters: Cluster[], mergeGroups: string[][], occurrencesById?: Map<string, Occurrence>): Cluster[] {
  const byId = new Map(clusters.map((c) => [c.id, c] as const));
  const uf = new UnionFind(clusters.length);
  const indexOf = new Map(clusters.map((c, i) => [c.id, i] as const));

  for (const group of mergeGroups) {
    const validIds = group.filter((id) => byId.has(id));
    for (let i = 1; i < validIds.length; i++) {
      const a = indexOf.get(validIds[0]);
      const b = indexOf.get(validIds[i]);
      if (a !== undefined && b !== undefined) uf.union(a, b);
    }
  }

  const groups = new Map<number, Cluster[]>();
  clusters.forEach((c, i) => {
    const root = uf.find(i);
    const arr = groups.get(root);
    if (arr) arr.push(c);
    else groups.set(root, [c]);
  });

  const result: Cluster[] = [];
  for (const members of groups.values()) {
    if (members.length === 1) {
      result.push(members[0]);
      continue;
    }
    const occurrenceIds = Array.from(new Set(members.flatMap((m) => m.occurrenceIds)));
    const earliestCandidates = members.map((m) => m.earliestOccurrenceId);
    let earliestOccurrenceId: string;
    if (occurrencesById) {
      earliestOccurrenceId = [...earliestCandidates].sort((a, b) => {
        const at = occurrencesById.get(a)?.timestampRange[0] ?? "";
        const bt = occurrencesById.get(b)?.timestampRange[0] ?? "";
        return at < bt ? -1 : at > bt ? 1 : a < b ? -1 : 1;
      })[0];
    } else {
      earliestOccurrenceId = [...earliestCandidates].sort()[0];
    }
    const laterOccurrenceIds = occurrenceIds.filter((id) => id !== earliestOccurrenceId);
    result.push({
      id: clusterId(occurrenceIds),
      motif: members[0].motif,
      occurrenceIds,
      earliestOccurrenceId,
      laterOccurrenceIds,
    });
  }
  return result;
}
