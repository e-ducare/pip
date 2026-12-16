import type { ReviewStatus } from "../feedback-reviewer/feedback-data";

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
