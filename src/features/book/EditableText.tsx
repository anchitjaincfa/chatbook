"use client";

/**
 * Inline-editable text for the block types the product allows editing on: narrative, quote,
 * superlative rationale, and callback connective text. Enforces the BLOCK_TEXT_LIMITS character
 * cap from the frozen contract (can't type past it) and labels edited text so it's never
 * mistaken for the AI-generated original.
 */
export function EditableText({
  value,
  maxLength,
  edited,
  onChange,
  ariaLabel,
  className = "",
}: {
  value: string;
  maxLength: number;
  edited: boolean;
  onChange: (text: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div className="group/edit">
      <textarea
        aria-label={ariaLabel}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value.slice(0, maxLength))}
        rows={Math.max(2, Math.ceil(value.length / 42))}
        className={`w-full resize-y rounded-md border border-transparent bg-transparent px-1 py-0.5 leading-relaxed transition-colors hover:border-paper-border focus:border-accent focus:bg-background focus:outline-none ${className}`}
      />
      <div className="flex items-center justify-between text-[0.65rem] text-muted">
        {edited ? (
          <span className="rounded-full bg-accent/10 px-2 py-0.5 font-medium uppercase tracking-wide text-accent">
            Edited by you
          </span>
        ) : (
          <span />
        )}
        <span>
          {value.length}/{maxLength}
        </span>
      </div>
    </div>
  );
}
