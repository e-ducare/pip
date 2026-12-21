"use client";

import type {
  ReviewDecision,
  ReviewStatus,
} from "../feedback-infrastructure-reviewer/feedback-data";

export type BadgeStatus = ReviewStatus | "updated" | "locked";

export type DataroomBadgeStatus = "replacement_required" | "rejected_optional" | "required_missing";

export type StatusBadgeProps =
  | { scope?: "review"; status: BadgeStatus }
  | { scope: "dataroom"; status: BadgeStatus | DataroomBadgeStatus };

type AnyBadgeStatus = BadgeStatus | DataroomBadgeStatus;

function badgeLabel(status: AnyBadgeStatus) {
  if (status === "approved") return "Approved";
  if (status === "locked") return "Approved · Locked";
  if (status === "updated") return "Updated";
  if (status === "changes_requested") return "Changes requested";
  if (status === "replacement_required") return "Replacement required";
  if (status === "rejected_optional") return "Rejected · Optional";
  if (status === "required_missing") return "Required";
  return "Awaiting review";
}

function badgeClasses(status: AnyBadgeStatus) {
  if (status === "approved" || status === "locked" || status === "updated") {
    return "border-grass/25 bg-cucumber text-grass-dark";
  }
  if (
    status === "changes_requested" ||
    status === "replacement_required" ||
    status === "rejected_optional" ||
    status === "required_missing"
  ) {
    return "border-red-300 bg-red-50 text-red-700";
  }
  return "border-grey-mid bg-grey-light text-grey-ink";
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-[0.04em] ${badgeClasses(status)}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {badgeLabel(status)}
    </span>
  );
}

export function ReviewerNote({
  feedback,
  heading = "Reviewer feedback",
}: {
  feedback?: string;
  heading?: string;
}) {
  if (!feedback) return null;

  return (
    <aside className="mb-3 rounded-md border-l-2 border-red-400 bg-red-50 px-3.5 py-3">
      <p className="text-[11px] font-bold text-red-800">{heading}</p>
      <p className="mt-1 text-xs leading-[1.6] text-red-800">{feedback}</p>
    </aside>
  );
}

export function SectionHeading({
  id,
  number,
  title,
  note,
  status,
}: {
  id: string;
  number: string;
  title: string;
  note: string;
  status?: BadgeStatus;
}) {
  return (
    <div className="mb-4.5 flex flex-wrap items-end justify-between gap-3 border-b border-grey-mid pb-3.5">
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="text-[11px] font-bold tracking-widest text-grass">{number}</span>
        <h2 id={id} className="text-2xl font-bold tracking-[-0.04em]">
          {title}
        </h2>
        {status && <StatusBadge status={status} />}
      </div>
      <p className="max-w-75 text-xs leading-relaxed text-grey-ink">{note}</p>
    </div>
  );
}

export function ReviewTools({
  decision,
  mode,
  onChange,
}: {
  decision: ReviewDecision;
  mode: "edit" | "preview";
  onChange: (patch: Partial<ReviewDecision>) => void;
}) {
  const needsChanges = decision.status === "changes_requested";

  if (decision.locked && decision.status === "approved") {
    return (
      <p className="mt-3 text-[11px] font-medium text-grass-dark">
        Approved in a previous review round. Locked against further edits.
      </p>
    );
  }

  if (mode === "preview") {
    return needsChanges ? (
      <div className="mt-2">
        <ReviewerNote
          heading="Reason for requested change"
          feedback={decision.feedback || "No reason provided yet."}
        />
      </div>
    ) : null;
  }

  return (
    <div className="mt-3.5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={decision.status === "approved"}
          onClick={() => onChange({ status: "approved" })}
          className={`cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
            decision.status === "approved"
              ? "border-grass bg-grass text-gallifrey"
              : "border-grey-mid bg-gallifrey text-body hover:border-grass hover:bg-cucumber"
          }`}
        >
          ✓ Approve
        </button>
        <button
          type="button"
          aria-pressed={needsChanges}
          onClick={() => onChange({ status: "changes_requested" })}
          className={`cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
            needsChanges
              ? "border-red-600 bg-red-600 text-white"
              : "border-grey-mid bg-gallifrey text-body hover:border-red-400 hover:bg-red-50"
          }`}
        >
          Request changes
        </button>
      </div>
      {needsChanges && (
        <label className="mt-3 block">
          <span className="mb-1.5 block text-[11px] font-semibold text-red-800">
            Reason for requested change <span aria-hidden="true">*</span>
          </span>
          <textarea
            value={decision.feedback}
            onChange={(event) => onChange({ feedback: event.target.value })}
            required
            aria-required="true"
            placeholder="Explain what needs to change and why."
            rows={2}
            className="w-full resize-y rounded-md border border-red-300 bg-gallifrey px-3 py-2.5 text-xs leading-relaxed text-body outline-none placeholder:text-grey-ink focus:border-red-500 focus:ring-3 focus:ring-red-500/15"
          />
        </label>
      )}
    </div>
  );
}

export function BulkReviewToolbar({
  totalCount,
  unlockedCount,
  rejectAllOpen,
  rejectAllReason,
  onToggleRejectAll,
  onRejectAllReasonChange,
  onApproveAll,
  onApplyRejectAll,
  disabled = false,
}: {
  totalCount: number;
  unlockedCount: number;
  rejectAllOpen: boolean;
  rejectAllReason: string;
  onToggleRejectAll: () => void;
  onRejectAllReasonChange: (value: string) => void;
  onApproveAll: () => void;
  onApplyRejectAll: () => void;
  disabled?: boolean;
}) {
  const lockedCount = Math.max(0, totalCount - unlockedCount);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-grey-mid bg-gallifrey px-4 py-3">
        <p className="text-xs text-grey-ink">
          <span className="font-semibold text-body">{totalCount}</span>{" "}
          {totalCount === 1 ? "student" : "students"}
          {lockedCount > 0 ? ` · ${lockedCount} locked from prior round` : ""} · Bulk action:
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled || unlockedCount === 0}
            onClick={onApproveAll}
            className="cursor-pointer rounded-md border border-grass/40 bg-cucumber px-3 py-1.5 text-xs font-semibold text-grass-dark transition-colors enabled:hover:border-grass enabled:hover:bg-grass enabled:hover:text-gallifrey disabled:cursor-not-allowed disabled:opacity-50"
          >
            ✓ Approve all
          </button>
          <button
            type="button"
            disabled={disabled || unlockedCount === 0}
            aria-expanded={rejectAllOpen}
            onClick={onToggleRejectAll}
            className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              rejectAllOpen
                ? "border-red-600 bg-red-600 text-white"
                : "border-red-300 bg-red-50 text-red-700 enabled:hover:border-red-500 enabled:hover:bg-red-100"
            }`}
          >
            × Reject all
          </button>
        </div>
      </div>

      {rejectAllOpen && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-4">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-semibold text-red-800">
              Reason for rejecting all unlocked rows ({unlockedCount}){" "}
              <span aria-hidden="true">*</span>
            </span>
            <textarea
              value={rejectAllReason}
              onChange={(event) => onRejectAllReasonChange(event.target.value)}
              rows={2}
              placeholder="Explain what needs to change across the student rows. You can still override individual rows afterward."
              className="w-full resize-y rounded-md border border-red-300 bg-gallifrey px-3 py-2 text-xs leading-relaxed text-body outline-none placeholder:text-grey-ink focus:border-red-500 focus:ring-3 focus:ring-red-500/15"
            />
          </label>
          <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onToggleRejectAll}
              className="cursor-pointer rounded-md border border-grey-mid bg-gallifrey px-3 py-1.5 text-xs font-semibold text-grey-ink hover:text-body"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={rejectAllReason.trim().length === 0}
              onClick={onApplyRejectAll}
              className="cursor-pointer rounded-md border border-red-600 bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Apply to {unlockedCount} {unlockedCount === 1 ? "row" : "rows"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
