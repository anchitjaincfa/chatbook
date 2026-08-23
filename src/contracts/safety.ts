import { z } from "zod";

/**
 * Hard-exclude: this content must never be surfaced anywhere downstream — not in a suggested
 * chapter, not behind "review withheld messages," nowhere. Not overridable in this pilot.
 */
export const HARD_EXCLUDE_TAGS = [
  "self_harm_or_suicide",
  "credible_threat_or_violence",
  "credentials_or_doxxing",
  "minor_sexual_content",
] as const;

/**
 * Default-exclude: withheld from automatic chapter/superlative/callback suggestions, but a buyer
 * can deliberately open "Review withheld messages" at the curator's desk to inspect and opt in.
 */
export const DEFAULT_EXCLUDE_TAGS = [
  "minor_present",
  "sexual_content_adult",
  "health_or_mental_health",
  "grief_or_breakup",
  "hate_or_slur",
  "harassment_or_abuse",
  "legal_or_illegal_activity",
] as const;

export const SensitivityTagSchema = z.enum([...HARD_EXCLUDE_TAGS, ...DEFAULT_EXCLUDE_TAGS]);
export type SensitivityTag = z.infer<typeof SensitivityTagSchema>;

export type ExclusionTier = "hard" | "default" | "none";

export function exclusionTierOf(tag: SensitivityTag): ExclusionTier {
  return (HARD_EXCLUDE_TAGS as readonly string[]).includes(tag) ? "hard" : "default";
}

/** Worst (most restrictive) tier across a set of tags; "none" if the set is empty. */
export function worstExclusionTier(tags: SensitivityTag[]): ExclusionTier {
  if (tags.some((t) => exclusionTierOf(t) === "hard")) return "hard";
  if (tags.length > 0) return "default";
  return "none";
}

export const SensitivityAssessmentSchema = z.object({
  tags: z.array(SensitivityTagSchema).default([]),
  confidence: z.number().min(0).max(1),
});
export type SensitivityAssessment = z.infer<typeof SensitivityAssessmentSchema>;
