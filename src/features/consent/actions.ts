"use server";

import { z } from "zod";
import { getSupabaseServerClient } from "@/lib/server/supabase-client";

const WaitlistInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  occasion: z.enum(["fantasy-football", "anniversary", "family", "friend-group"]).default("fantasy-football"),
  expectedCopies: z.coerce.number().int().min(1).max(50).default(1),
  depositIntent: z.coerce.boolean().default(false),
  occasionDate: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export type WaitlistFormState = { status: "idle" | "success" | "error"; message?: string };

export async function submitWaitlist(
  _prev: WaitlistFormState,
  formData: FormData
): Promise<WaitlistFormState> {
  const parsed = WaitlistInputSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    occasion: formData.get("occasion") || "fantasy-football",
    expectedCopies: formData.get("expectedCopies") || 1,
    depositIntent: formData.get("depositIntent") === "on",
    occasionDate: formData.get("occasionDate") || undefined,
    notes: formData.get("notes") || undefined,
  });

  if (!parsed.success) {
    return { status: "error", message: "Please check the form — something didn't look right." };
  }

  try {
    const supabase = getSupabaseServerClient();
    // supabase-js's rpc() types its args param from a generated Database type we don't have for
    // this pilot's hand-written RPC functions; the eslint-disable is scoped to this one untyped
    // call, not a broad escape hatch.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.rpc as any)("chatbook_waitlist_insert", {
      p_name: parsed.data.name,
      p_email: parsed.data.email,
      p_occasion: parsed.data.occasion,
      p_expected_copies: parsed.data.expectedCopies,
      p_deposit_intent: parsed.data.depositIntent,
      p_occasion_date: parsed.data.occasionDate || null,
      p_notes: parsed.data.notes || null,
    });
    if (error) throw error;
    return {
      status: "success",
      message: "You're on the list. This is a non-binding expression of interest — we'll follow up before anything is charged.",
    };
  } catch {
    return { status: "error", message: "Something went wrong on our end. Please try again in a moment." };
  }
}
