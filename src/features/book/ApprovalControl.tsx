"use client";

/**
 * Page-level approval at the curator's desk. Deliberately explicit copy — this is the sign-off
 * that gates the PDF download, so it names exactly what the curator is vouching for.
 */
export function ApprovalControl({
  pageLabel,
  approved,
  editedByUser,
  approvedAt,
  onApprove,
  onUnapprove,
}: {
  pageLabel: string;
  approved: boolean;
  editedByUser: boolean;
  approvedAt?: string;
  onApprove: () => void;
  onUnapprove: () => void;
}) {
  return (
    <div className="rounded-lg border border-dashed border-paper-border p-3">
      <label className="flex items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={approved}
          onChange={(e) => (e.target.checked ? onApprove() : onUnapprove())}
          className="mt-0.5 h-4 w-4 accent-accent"
        />
        <span className="text-ink-soft">
          I reviewed this page — quotes, names, dates, and AI-written text — for accuracy, privacy,
          and tone.
          <span className="ml-1 text-muted">({pageLabel})</span>
        </span>
      </label>
      <div className="mt-1.5 pl-6 text-xs">
        {approved ? (
          <span className="text-accent">
            Approved{approvedAt ? ` · ${new Date(approvedAt).toLocaleString()}` : ""}
          </span>
        ) : editedByUser ? (
          <span className="text-muted">
            This page was edited after its last approval — it needs a fresh review.
          </span>
        ) : (
          <span className="text-muted">Not yet approved.</span>
        )}
      </div>
    </div>
  );
}
