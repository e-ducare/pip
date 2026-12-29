import Image from "next/image";
import Link from "next/link";
import type { DataroomAuditEvent, DataroomStatus } from "@/lib/dataroom";

const STATUS_META: Record<DataroomStatus, { label: string; classes: string; dotClasses: string }> =
  {
    draft: {
      label: "Draft",
      classes: "border-grey-mid bg-grey-light text-grey-ink",
      dotClasses: "bg-grey-ink",
    },
    in_review: {
      label: "In review",
      classes: "border-courgette bg-cucumber text-grass-dark",
      dotClasses: "bg-grass",
    },
    needs_revision: {
      label: "Needs revision",
      classes: "border-red-300 bg-red-50 text-red-700",
      dotClasses: "bg-red-600",
    },
    approved: {
      label: "Approved · Locked",
      classes: "border-grass/30 bg-cucumber text-grass-dark",
      dotClasses: "bg-grass",
    },
  };

export function DataroomStatusPill({ status, round }: { status: DataroomStatus; round?: number }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-[0.04em] ${meta.classes}`}
    >
      <span className={`size-1.5 rounded-full ${meta.dotClasses}`} aria-hidden="true" />
      {meta.label}
      {round ? ` · Round ${round}` : ""}
    </span>
  );
}

export function DataroomHeader({
  projectId,
  mode,
  status,
  round,
  previewMode = false,
  canSwitchView = false,
  showProjectLink = false,
}: {
  projectId: string;
  mode: "upload" | "review";
  status: DataroomStatus;
  round: number;
  previewMode?: boolean;
  canSwitchView?: boolean;
  showProjectLink?: boolean;
}) {
  const otherHref = previewMode
    ? mode === "upload"
      ? `/protected/projects/${projectId}/dataroom-reviewer`
      : `/protected/projects/${projectId}/dataroom-applicant`
    : mode === "upload"
      ? `/protected/projects/${projectId}/dataroom?view=reviewer`
      : `/protected/projects/${projectId}/dataroom?view=applicant`;
  const otherLabel = mode === "upload" ? "Reviewer view" : "Applicant view";

  return (
    <header className="mb-6.75 flex flex-wrap items-center justify-between gap-3 max-[600px]:mb-4.5">
      <div className="flex items-center gap-3">
        <Image
          className="block size-12 rounded-full object-cover max-[600px]:size-10.5"
          src="/images/educare-logo.png"
          alt="E-ducare logo"
          width={48}
          height={48}
          priority
        />
        <div>
          <p className="text-[9px] font-bold tracking-[0.19em] text-grey-ink uppercase">E-DUCARE</p>
          <p className="mt-0.75 text-[17px] font-bold tracking-[-0.035em] text-body">
            {mode === "upload" ? "Dataroom" : "Dataroom Review"}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <DataroomStatusPill status={status} round={round} />
        {!previewMode && showProjectLink && (
          <Link
            href={`/protected/projects/${projectId}`}
            className="rounded-full border border-grey-mid bg-gallifrey px-3 py-1 text-[11px] font-semibold text-body transition-colors hover:border-grey-ink hover:bg-grey-light"
          >
            ← Project overview
          </Link>
        )}
        {(previewMode || canSwitchView) && (
          <Link
            href={otherHref}
            className="rounded-full border border-grey-mid bg-gallifrey px-3 py-1 text-[11px] font-semibold text-body transition-colors hover:border-grey-ink hover:bg-grey-light"
          >
            {otherLabel} →
          </Link>
        )}
      </div>
    </header>
  );
}

export function FileDocIcon({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" focusable="false">
      <path d="M6 2.75h8l4 4v14.5H6z" fill="currentColor" opacity=".12" />
      <path d="M14 2.75v4h4" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8.5 10.5h7M8.5 13.5h7M8.5 16.5h7" stroke="currentColor" strokeWidth="1.5" />
      <path d="M11 10.5v6M14 10.5v6" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

export function CheckMarkIcon({ className = "size-3.25" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 20 20" fill="none">
      <path
        d="m4.5 10.5 3.4 3.4 7.6-8"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

export function AuditTrailCard({ events }: { events: DataroomAuditEvent[] }) {
  if (events.length === 0) return null;

  return (
    <section
      className="mt-6 rounded-[13px] border border-grey-mid bg-gallifrey px-7 py-6 max-[600px]:px-5"
      aria-labelledby="audit-trail-title"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-[9px] font-bold tracking-[0.17em] text-grey-ink uppercase">
            Audit trail
          </p>
          <h2 id="audit-trail-title" className="mt-1 text-[15px] font-bold text-body">
            Version & review history
          </h2>
        </div>
        <span className="rounded-full bg-grey-light px-2.5 py-1 text-[10px] font-semibold text-grey-ink">
          {events.length} {events.length === 1 ? "event" : "events"}
        </span>
      </div>

      <ol className="grid gap-3 border-l-2 border-grey-mid pl-4">
        {events.map((event) => (
          <li key={event.id} className="relative">
            <span
              className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-gallifrey bg-grass"
              aria-hidden="true"
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <p className="text-[12px] font-semibold text-body">{event.summary}</p>
              <span className="text-[10px] text-grey-ink">
                Round {event.round} · {event.actor} · {event.timestamp}
              </span>
            </div>
            {event.detail && <p className="mt-0.5 text-[11px] text-grey-ink">{event.detail}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function EmailNotificationNotice({
  recipient,
  subject,
  body,
}: {
  recipient: string;
  subject: string;
  body: string;
}) {
  return (
    <aside
      className="mt-4 rounded-[8px] border border-courgette bg-cucumber px-4 py-3 text-[11px] leading-relaxed text-body"
      role="status"
    >
      <p className="text-[10px] font-bold tracking-[0.08em] text-grass-dark uppercase">
        UI Preview · Automated email payload (not sent yet)
      </p>
      <p className="mt-1">
        <strong className="font-semibold">To:</strong> {recipient}
      </p>
      <p>
        <strong className="font-semibold">Subject:</strong> {subject}
      </p>
      <p className="mt-1 whitespace-pre-line text-grey-ink">{body}</p>
    </aside>
  );
}
