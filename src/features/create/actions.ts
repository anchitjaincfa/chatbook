"use server";

import { z } from "zod";
import { getSupabaseServerClient } from "../../lib/server/supabase-client";

/**
 * Email capture for the live /create flow -- lands in the same `chatbook_waitlist` table as the
 * pilot waitlist form (src/features/consent/actions.ts), distinguished by `p_notes`. This is
 * intentionally minimal: a name is optional (defaults to "ChatBook user") and every other RPC
 * argument uses a fixed, reasonable default since this isn't the pilot-interest form.
 */
const CreateEmailInputSchema = z.object({
  name: z.string().trim().min(1).max(120).default("ChatBook user"),
  email: z.string().trim().email().max(200),
});

export type SubmitCreateEmailResult =
  | { status: "success" }
  | { status: "error"; message: string };

export async function submitCreateEmail(input: {
  name?: string;
  email: string;
}): Promise<SubmitCreateEmailResult> {
  const parsed = CreateEmailInputSchema.safeParse({
    name: input.name?.trim() || "ChatBook user",
    email: input.email,
  });

  if (!parsed.success) {
    return { status: "error", message: "Please enter a valid email address." };
  }

  try {
    const supabase = getSupabaseServerClient();
    // supabase-js's rpc() types its args param from a generated Database type we don't have for
    // this pilot's hand-written RPC functions; the eslint-disable is scoped to this one untyped
    // call, not a broad escape hatch. Mirrors src/features/consent/actions.ts's call pattern.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.rpc as any)("chatbook_waitlist_insert", {
      p_name: parsed.data.name,
      p_email: parsed.data.email,
      p_occasion: "fantasy-football",
      p_expected_copies: 1,
      p_deposit_intent: false,
      p_occasion_date: null,
      p_notes: "live /create upload",
    });
    if (error) throw error;
    return { status: "success" };
  } catch {
    return {
      status: "error",
      message: "Something went wrong saving your email. Please try again in a moment.",
    };
  }
}
