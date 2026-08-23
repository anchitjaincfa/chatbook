/**
 * Stage 4: for each cluster hypothesis, verify whether the later ("now") occurrence(s) genuinely
 * reference/callback to the earliest ("then") occurrence -- not just lexical similarity from the
 * fuzzy clustering pass. Requires a live model call. Only clusters verified `true` here may later
 * become `callback` blocks in the composed book (compose.ts enforces this).
 */

import { VerifiedCallbackSchema, type Cluster, type VerifiedCallback } from "../../contracts/pipeline";
import type { Message } from "../../contracts/messages";
import { REASONING_MODEL, generateStructured, type UsageTally } from "./model-client";

const SYSTEM_PROMPT = `You are the verification stage of a group-chat-to-photobook pipeline. You are given a cluster
hypothesis: an EARLIEST message window (the claimed origin of a recurring joke/rivalry/prediction)
and one or more LATER message windows (claimed callbacks to it), both drawn from the real chat
export.

Your job: decide whether the later message(s) genuinely reference or callback to the earlier
moment -- continuing the same bit, calling back the same nickname/prediction/rivalry, reacting to
how it turned out -- as opposed to merely using similar words by coincidence (e.g. two unrelated
messages that both happen to mention "curse" or "round 1" without actually being the same running
joke).

Rules:
1. Only cite message IDs that appear in the supplied windows.
2. Set "verified" to true only if you are confident the later message(s) are a real callback to the
   earlier one -- when in doubt, set it to false and explain why in "reason".
3. "reason" must be a short, concrete explanation grounded in the actual message text (<=300 chars).
4. "thenMessageId" must be the single message ID in the EARLIEST window that most specifically
   establishes the motif. "nowMessageIds" must be the message ID(s) in the LATER window(s) that
   actually perform the callback.`;

function formatWindow(messages: Message[]): string {
  return messages.map((m) => `[${m.id}] (${m.timestamp}) ${m.sender}: ${m.text}`).join("\n");
}

function buildPrompt(cluster: Cluster, thenWindow: Message[], nowWindow: Message[]): string {
  return `Cluster motif (provisional label from clustering, may be imprecise): "${cluster.motif}"

EARLIEST window (claimed origin):
${formatWindow(thenWindow)}

LATER window(s) (claimed callback(s)):
${formatWindow(nowWindow)}

Valid message IDs -- thenMessageId must come from the EARLIEST window, nowMessageIds from the LATER window:
EARLIEST: ${thenWindow.map((m) => m.id).join(", ")}
LATER: ${nowWindow.map((m) => m.id).join(", ")}`;
}

export interface VerifyCallbackResult {
  verifiedCallback: VerifiedCallback;
  usage: UsageTally;
}

/**
 * Pure post-check: forces a candidate VerifiedCallback to be internally consistent with the actual
 * source windows it was verified against -- if the model cited an id outside the given windows,
 * the callback is downgraded to verified:false rather than trusted as-is. Kept separate from
 * `verifyCallback` so it's unit-testable without a live model call.
 */
export function sanitizeVerifiedCallback(candidate: VerifiedCallback, thenWindow: Message[], nowWindow: Message[]): VerifiedCallback {
  const thenIds = new Set(thenWindow.map((m) => m.id));
  const nowIds = new Set(nowWindow.map((m) => m.id));

  const thenOk = thenIds.has(candidate.thenMessageId);
  const validNowIds = candidate.nowMessageIds.filter((id) => nowIds.has(id));
  const nowOk = validNowIds.length > 0;

  if (thenOk && nowOk && validNowIds.length === candidate.nowMessageIds.length) {
    return candidate;
  }

  return {
    ...candidate,
    verified: false,
    reason: thenOk && nowOk
      ? candidate.reason.slice(0, 300)
      : "Downgraded: model cited a message id outside the supplied then/now source windows.",
    thenMessageId: thenOk ? candidate.thenMessageId : (thenWindow[0]?.id ?? candidate.thenMessageId),
    nowMessageIds: nowOk ? validNowIds : (nowWindow[0] ? [nowWindow[0].id] : candidate.nowMessageIds),
  };
}

export interface SourceWindow {
  clusterId: string;
  thenWindow: Message[];
  nowWindow: Message[];
}

/**
 * Calls the reasoning model to verify one cluster hypothesis. `thenWindow`/`nowWindow` should be
 * the original source messages surrounding (not just exactly at) the claimed earliest/later
 * occurrence message ids, so the model has real conversational context to judge from.
 */
export async function verifyCallback(cluster: Cluster, window: SourceWindow): Promise<VerifyCallbackResult> {
  const { object, usage } = await generateStructured({
    stage: "verify",
    model: REASONING_MODEL,
    schema: VerifiedCallbackSchema.omit({ clusterId: true }),
    system: SYSTEM_PROMPT,
    prompt: buildPrompt(cluster, window.thenWindow, window.nowWindow),
  });

  const parsed = VerifiedCallbackSchema.parse({ ...object, clusterId: cluster.id });
  const sanitized = sanitizeVerifiedCallback(parsed, window.thenWindow, window.nowWindow);

  return { verifiedCallback: sanitized, usage };
}
