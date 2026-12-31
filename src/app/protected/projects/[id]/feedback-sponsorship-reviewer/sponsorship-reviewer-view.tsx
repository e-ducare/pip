"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CURRENCY_META,
  NARRATIVE_FIELD_KEYS,
  SPONSORSHIP_BASE_HEADER_FIELD_KEYS,
  SPONSORSHIP_COST_KEYS,
  SPONSORSHIP_COST_LABELS,
  SPONSORSHIP_HEADER_FIELD_KEYS,
  SPONSORSHIP_HEADER_FIELD_LABELS,
  formatDateDDMMYYYY,
  type ProjectCurrency,
  type SponsorshipHeaderFieldKey,
} from "@/lib/project-validation";
import type { SponsorshipStudentRecord } from "@/lib/projects";
import { ProgressSavedBanner } from "../../_components/form-action-bar";
import type { ReviewDecision } from "../feedback-infrastructure-reviewer/feedback-data";
import {
  BulkReviewToolbar,
  ReviewTools,
  ReviewerNote,
  SectionHeading,
  StatusBadge,
  type BadgeStatus,
} from "../_shared/review-ui";
import type { SponsorshipHeaderMeta } from "./sponsorship-review-data";

export type SponsorshipReviewerViewProps = {
  projectId?: string;
  meta: SponsorshipHeaderMeta;
  students: SponsorshipStudentRecord[];
  initialHeaderDecisions: Record<SponsorshipHeaderFieldKey, ReviewDecision>;
  initialStudentDecisions: Record<string, ReviewDecision>;
  readOnly?: boolean;
  statusBanner?: {
    badge: string;
    message: string;
    tone?: "neutral" | "success" | "warning";
  };
};

function badgeStatusFor(decision: ReviewDecision): BadgeStatus {
  if (decision.locked && decision.status === "approved") return "locked";
  return decision.status;
}

function formatMoney(raw: string | null | undefined, currency: ProjectCurrency): string {
  if (!raw) return "0";
  const value = Number(raw);
  if (!Number.isFinite(value)) return "0";
  const decimals = CURRENCY_META[currency].decimals;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function SponsorshipReviewerView({
  projectId,
  meta,
  students,
  initialHeaderDecisions,
  initialStudentDecisions,
  readOnly = false,
  statusBanner,
}: SponsorshipReviewerViewProps) {
  const router = useRouter();
  const isConnected = Boolean(projectId);
  const [headerDecisions, setHeaderDecisions] = useState(initialHeaderDecisions);
  const [studentDecisions, setStudentDecisions] = useState(initialStudentDecisions);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    // Expand the first student requiring changes (or first student overall) by default.
    const rejected = students.find(
      (s) => initialStudentDecisions[s.id]?.status === "changes_requested",
    );
    return new Set(rejected ? [rejected.id] : students[0] ? [students[0].id] : []);
  });
  const [rejectAllOpen, setRejectAllOpen] = useState(false);
  const [rejectAllReason, setRejectAllReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState("");
  const [submittedOutcome, setSubmittedOutcome] = useState<"needs_revision" | "approved" | null>(
    null,
  );

  const effectiveMode: "edit" | "preview" = readOnly || submittedOutcome ? "preview" : "edit";
  const isPreview = effectiveMode === "preview";

  function updateHeaderDecision(key: SponsorshipHeaderFieldKey, patch: Partial<ReviewDecision>) {
    if (isPreview) return;
    setHeaderDecisions((current) => {
      const existing = current[key] ?? { status: "pending", feedback: "" };
      if (existing.locked) return current;
      return { ...current, [key]: { ...existing, ...patch } };
    });
  }

  function updateStudentDecision(studentId: string, patch: Partial<ReviewDecision>) {
    if (isPreview) return;
    setStudentDecisions((current) => {
      const existing = current[studentId] ?? { status: "pending", feedback: "" };
      if (existing.locked) return current;
      return { ...current, [studentId]: { ...existing, ...patch } };
    });
    if (patch.status === "changes_requested") {
      setExpandedIds((prev) => new Set(prev).add(studentId));
    }
  }

  function toggleExpanded(studentId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  const unlockedStudentIds = students
    .map((s) => s.id)
    .filter((id) => !studentDecisions[id]?.locked);

  function handleApproveAll() {
    if (isPreview) return;
    setStudentDecisions((current) => {
      const next = { ...current };
      for (const id of unlockedStudentIds) {
        next[id] = { status: "approved", feedback: "", locked: false };
      }
      return next;
    });
    setRejectAllOpen(false);
    setRejectAllReason("");
  }

  function handleApplyRejectAll() {
    const reason = rejectAllReason.trim();
    if (isPreview || !reason) return;
    setStudentDecisions((current) => {
      const next = { ...current };
      for (const id of unlockedStudentIds) {
        next[id] = { status: "changes_requested", feedback: reason, locked: false };
      }
      return next;
    });
    setRejectAllOpen(false);
    setRejectAllReason("");
  }

  const headerValues: Record<SponsorshipHeaderFieldKey, string> = {
    title: meta.title || "—",
    location: meta.location || "—",
    projectDurationMonths: meta.projectDurationMonths
      ? `${meta.projectDurationMonths} months`
      : "—",
    situation: meta.situation || "—",
    risk: meta.risk || "—",
    goal: meta.goal || "—",
    mission: meta.mission || "—",
    change: meta.change || "—",
    sustainability: meta.sustainability || "—",
  };

  const allDecisions: ReviewDecision[] = [
    ...SPONSORSHIP_HEADER_FIELD_KEYS.map(
      (key) => headerDecisions[key] ?? { status: "pending", feedback: "" },
    ),
    ...students.map((s) => studentDecisions[s.id] ?? { status: "pending", feedback: "" }),
  ];

  const counts = allDecisions.reduce(
    (acc, d) => {
      acc[d.status] += 1;
      return acc;
    },
    { pending: 0, approved: 0, changes_requested: 0 },
  );

  const missingFeedbackCount = allDecisions.filter(
    (d) => d.status === "changes_requested" && d.feedback.trim().length === 0,
  ).length;

  const grandTotalLocal = students.reduce((sum, s) => sum + (Number(s.totalLocal) || 0), 0);

  const canSubmit =
    isConnected &&
    !isPreview &&
    !saving &&
    !submitting &&
    counts.pending === 0 &&
    missingFeedbackCount === 0;

  async function sendReview(action: "save_and_exit" | "submit") {
    if (!projectId || isPreview) return;
    if (missingFeedbackCount > 0) {
      setError(
        `Add a written reason for the ${missingFeedbackCount} item${missingFeedbackCount === 1 ? "" : "s"} marked as changes requested before ${action === "save_and_exit" ? "saving" : "submitting"}.`,
      );
      return;
    }

    setError("");
    if (action === "save_and_exit") setSaving(true);
    else setSubmitting(true);

    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/sponsorship-review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            headerDecisions,
            studentDecisions,
          }),
        },
      );
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        outcome?: "in_progress" | "needs_revision" | "approved";
        error?: string;
      } | null;

      if (!response.ok || !result?.ok) {
        setError(result?.error || "Could not save review. Please try again.");
        return;
      }

      if (action === "save_and_exit") {
        setSavedBanner(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (result.outcome === "approved" || result.outcome === "needs_revision") {
        setSubmittedOutcome(result.outcome);
        router.refresh();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch {
      setError("Could not save review. Please try again.");
    } finally {
      setSaving(false);
      setSubmitting(false);
    }
  }

  if (savedBanner) {
    return <ProgressSavedBanner />;
  }

  const headerPillText = statusBanner
    ? statusBanner.badge
    : submittedOutcome === "approved"
      ? "Approved"
      : submittedOutcome === "needs_revision"
        ? `Round ${meta.currentRound} · Needs revision`
        : isConnected
          ? `Round ${meta.currentRound} · Submitted`
          : "Demo · Preview";

  return (
    <main className="mx-auto w-full max-w-270 space-y-8 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-grey-mid pb-5">
        <div className="flex items-center gap-3.5">
          <Image
            src="/images/educare-logo.png"
            alt="E-ducare logo"
            width={44}
            height={44}
            className="size-11 rounded-full bg-semi-courgette"
          />
          <div>
            <p className="mb-1 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
              E-ducare / projects / sponsorship / feedback
            </p>
            <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.1] font-bold tracking-[-0.045em]">
              Sponsorship Feedback
            </h1>
          </div>
        </div>
        <span className="rounded-full border border-courgette bg-cucumber px-3 py-1.5 text-[10px] font-bold tracking-[0.08em] text-grass-dark uppercase">
          {headerPillText}
        </span>
      </header>

      {statusBanner && (
        <aside
          role="status"
          className={`rounded-xl border px-5 py-3.5 text-sm font-medium ${
            statusBanner.tone === "success"
              ? "border-grass/40 bg-cucumber text-grass-dark"
              : statusBanner.tone === "warning"
                ? "border-red-300 bg-red-50 text-red-800"
                : "border-grey-mid bg-gallifrey text-body"
          }`}
        >
          {statusBanner.message}
        </aside>
      )}

      {submittedOutcome && (
        <aside
          role="status"
          className={`rounded-xl border p-5 ${
            submittedOutcome === "approved"
              ? "border-grass/40 bg-cucumber text-grass-dark"
              : "border-red-300 bg-red-50 text-red-800"
          }`}
        >
          <p className="text-sm font-bold">
            {submittedOutcome === "approved"
              ? "Sponsorship project approved"
              : "Changes requested — returned to applicant"}
          </p>
          <p className="mt-1 text-xs leading-relaxed">
            {submittedOutcome === "approved"
              ? "All header fields and student rows are approved. The Project Dataroom is now available."
              : "Approved fields and rows are locked. The applicant can edit or delete rejected rows and resubmit."}
          </p>
          <div className="mt-3">
            <Link href="/protected" className="text-xs font-semibold underline underline-offset-2">
              Back to Dashboard →
            </Link>
          </div>
        </aside>
      )}

      {/* Summary card */}
      <section className="rounded-xl border border-grey-mid bg-gallifrey p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold tracking-[0.14em] text-grass uppercase">
              {meta.reference} · Sponsorship request · {meta.programName}
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-[-0.03em] text-body">{meta.title}</h2>
            <p className="mt-1 text-xs text-grey-ink">
              {meta.applicant}
              {meta.location ? ` · ${meta.location}` : ""} · Submitted {meta.submittedOn} ·{" "}
              <span className="font-semibold text-body">
                Total: {formatMoney(String(grandTotalLocal), meta.currency)} {meta.currency}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="rounded-full border border-grass/25 bg-cucumber px-2.5 py-1 text-grass-dark">
              {counts.approved} approved
            </span>
            <span className="rounded-full border border-red-300 bg-red-50 px-2.5 py-1 text-red-700">
              {counts.changes_requested} changes requested
            </span>
            <span className="rounded-full border border-grey-mid bg-grey-light px-2.5 py-1 text-grey-ink">
              {counts.pending} awaiting review
            </span>
          </div>
        </div>
      </section>

      {/* Section 01: Header fields */}
      <section aria-labelledby="sponsorship-header-fields">
        <SectionHeading
          id="sponsorship-header-fields"
          number="01"
          title="Project Header Fields"
          note="Approve or request changes for each header field. Currency is fixed after submission."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {SPONSORSHIP_BASE_HEADER_FIELD_KEYS.map((key) => {
            const decision = headerDecisions[key] ?? { status: "pending", feedback: "" };
            return (
              <article
                key={key}
                className={`rounded-xl border p-4.5 transition-colors ${
                  decision.status === "changes_requested"
                    ? "border-red-300 bg-red-50/60"
                    : "border-grey-mid bg-gallifrey"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold tracking-wide text-grey-ink uppercase">
                    {SPONSORSHIP_HEADER_FIELD_LABELS[key]}
                  </p>
                  <StatusBadge status={badgeStatusFor(decision)} />
                </div>
                <p className="mt-2 text-base font-semibold text-body">{headerValues[key]}</p>
                <ReviewTools
                  decision={decision}
                  mode={effectiveMode}
                  onChange={(patch) => updateHeaderDecision(key, patch)}
                />
              </article>
            );
          })}

          {/* Currency — explicitly fixed after submission */}
          <article className="rounded-xl border border-grey-mid bg-grey-light/70 p-4.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold tracking-wide text-grey-ink uppercase">
                Currency
              </p>
              <span className="inline-flex items-center rounded-full border border-grey-mid bg-gallifrey px-2.5 py-1 text-[10px] font-bold tracking-[0.04em] text-grey-ink">
                Fixed after submission
              </span>
            </div>
            <p className="mt-2 text-base font-semibold text-body">
              {CURRENCY_META[meta.currency].label}
            </p>
            <p className="mt-2 text-[11px] text-grey-ink">
              Currency can only be changed while the form is saved in progress, before submission.
            </p>
          </article>
        </div>
      </section>

      {/* Section 02: Narrative overview fields */}
      <section aria-labelledby="sponsorship-narrative-fields" className="space-y-4">
        <SectionHeading
          id="sponsorship-narrative-fields"
          number="02"
          title="Project Overview"
          note="Approve or request changes for each narrative field before reviewing sponsored students."
        />
        <div className="space-y-4">
          {NARRATIVE_FIELD_KEYS.map((key) => {
            const decision = headerDecisions[key] ?? { status: "pending", feedback: "" };
            return (
              <article
                key={key}
                className={`rounded-xl border p-5 transition-colors ${
                  decision.status === "changes_requested"
                    ? "border-red-300 bg-red-50/60"
                    : "border-grey-mid bg-gallifrey"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold tracking-tight text-body">
                    {SPONSORSHIP_HEADER_FIELD_LABELS[key]}
                  </h3>
                  <StatusBadge status={badgeStatusFor(decision)} />
                </div>
                <p className="mt-2.5 text-sm leading-relaxed whitespace-pre-wrap text-body">
                  {headerValues[key]}
                </p>
                <ReviewTools
                  decision={decision}
                  mode={effectiveMode}
                  onChange={(patch) => updateHeaderDecision(key, patch)}
                />
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 03: Expandable student cards */}
      <section aria-labelledby="sponsorship-students-review" className="space-y-4">
        <SectionHeading
          id="sponsorship-students-review"
          number="03"
          title={`Sponsored Students (${students.length})`}
          note="Inspect each student's itemized costs and approve or request changes per row."
        />

        {!isPreview && (
          <BulkReviewToolbar
            totalCount={students.length}
            unlockedCount={unlockedStudentIds.length}
            rejectAllOpen={rejectAllOpen}
            rejectAllReason={rejectAllReason}
            onToggleRejectAll={() => setRejectAllOpen((open) => !open)}
            onRejectAllReasonChange={setRejectAllReason}
            onApproveAll={handleApproveAll}
            onApplyRejectAll={handleApplyRejectAll}
            disabled={saving || submitting}
          />
        )}

        <div className="space-y-3">
          {students.map((student, index) => {
            const decision = studentDecisions[student.id] ?? { status: "pending", feedback: "" };
            const isExpanded = expandedIds.has(student.id);
            const displayName =
              `${student.firstname} ${student.surname}`.trim() || "Unnamed student";

            return (
              <article
                key={student.id}
                className={`overflow-hidden rounded-xl border transition-colors ${
                  decision.status === "changes_requested"
                    ? "border-red-300 bg-red-50/40"
                    : decision.status === "approved"
                      ? "border-grass/35 bg-gallifrey"
                      : "border-grey-mid bg-gallifrey"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 px-4.5 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(student.id)}
                    aria-expanded={isExpanded}
                    className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1 text-left"
                  >
                    <span className="text-xs font-bold text-grey-ink">#{index + 1}</span>
                    <span className="text-sm font-bold text-body">{displayName}</span>
                    <span className="text-xs text-grey-ink">
                      {student.schoolName || "No school"} · Age {student.age || "—"} ·{" "}
                      {student.grade || "—"} · {student.isBoarding ? "Boarding" : "Day"}
                    </span>
                    <span className="text-xs font-bold text-grass-dark tabular-nums">
                      {formatMoney(student.totalLocal, meta.currency)} {meta.currency}
                    </span>
                  </button>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <StatusBadge status={badgeStatusFor(decision)} />
                    <button
                      type="button"
                      onClick={() => toggleExpanded(student.id)}
                      className="cursor-pointer rounded-md border border-grey-mid bg-gallifrey px-2.5 py-1.5 text-[11px] font-semibold text-grey-ink hover:border-grass hover:text-body"
                    >
                      {isExpanded ? "Hide costs ▲" : "View costs ▼"}
                    </button>
                    {!isPreview && !decision.locked && (
                      <>
                        <button
                          type="button"
                          aria-label={`Approve student row ${index + 1}`}
                          aria-pressed={decision.status === "approved"}
                          onClick={() => updateStudentDecision(student.id, { status: "approved" })}
                          className={`grid size-8 cursor-pointer place-items-center rounded-md border text-xs font-bold transition-colors ${
                            decision.status === "approved"
                              ? "border-grass bg-grass text-gallifrey"
                              : "border-grey-mid bg-gallifrey text-body hover:border-grass hover:bg-cucumber"
                          }`}
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          aria-label={`Request changes for student row ${index + 1}`}
                          aria-pressed={decision.status === "changes_requested"}
                          onClick={() =>
                            updateStudentDecision(student.id, { status: "changes_requested" })
                          }
                          className={`grid size-8 cursor-pointer place-items-center rounded-md border text-xs font-bold transition-colors ${
                            decision.status === "changes_requested"
                              ? "border-red-600 bg-red-600 text-white"
                              : "border-grey-mid bg-gallifrey text-body hover:border-red-400 hover:bg-red-50"
                          }`}
                        >
                          ×
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Inline rejection comment shown immediately even if collapsed in preview/review */}
                {!isExpanded && decision.status === "changes_requested" && (
                  <div className="border-t border-red-200 px-4.5 py-3">
                    {isPreview ? (
                      <ReviewerNote
                        heading="Reason for requested change"
                        feedback={decision.feedback || "No reason provided yet."}
                      />
                    ) : (
                      <ReviewTools
                        decision={decision}
                        mode={effectiveMode}
                        onChange={(patch) => updateStudentDecision(student.id, patch)}
                      />
                    )}
                  </div>
                )}

                {isExpanded && (
                  <div className="border-t border-grey-mid bg-grey-light/35 px-4.5 py-4">
                    <dl className="mb-4 grid gap-3 text-xs sm:grid-cols-3 lg:grid-cols-4">
                      <div>
                        <dt className="font-semibold text-grey-ink">Going to next grade</dt>
                        <dd className="mt-0.5 font-medium text-body tabular-nums">
                          {formatDateDDMMYYYY(student.nextGradeDate) || "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-grey-ink">Siblings in Total</dt>
                        <dd className="mt-0.5 font-medium text-body tabular-nums">
                          {student.siblingsTotal || "0"}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-grey-ink">Siblings at Canaan</dt>
                        <dd className="mt-0.5 font-medium text-body tabular-nums">
                          {student.siblingsAtCanaan || "0"}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-grey-ink">Boarding</dt>
                        <dd className="mt-0.5 font-medium text-body">
                          {student.isBoarding ? "Yes" : "No"}
                        </dd>
                      </div>
                    </dl>

                    <div className="grid gap-2.5 rounded-lg border border-grey-mid bg-gallifrey p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                      {SPONSORSHIP_COST_KEYS.map((key) => (
                        <div key={key} className="flex items-center justify-between gap-2">
                          <span className="text-grey-ink">{SPONSORSHIP_COST_LABELS[key]}</span>
                          <span className="font-semibold text-body tabular-nums">
                            {formatMoney(student[key], meta.currency)}
                          </span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between gap-2 border-t border-grey-mid pt-2 sm:col-span-2 lg:col-span-4">
                        <span className="font-bold text-grass-dark">
                          Row Total ({meta.currency})
                        </span>
                        <span className="text-sm font-bold text-grass-dark tabular-nums">
                          {formatMoney(student.totalLocal, meta.currency)} {meta.currency}
                        </span>
                      </div>
                    </div>

                    <ReviewTools
                      decision={decision}
                      mode={effectiveMode}
                      onChange={(patch) => updateStudentDecision(student.id, patch)}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {!readOnly && (
        <footer className="border-t border-grey-mid pt-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-135 text-xs leading-relaxed text-grey-ink">
              {!isConnected
                ? "This is a standalone UI preview. Changes and decisions are held in local page state only."
                : submittedOutcome
                  ? "This review round has been saved."
                  : counts.pending > 0
                    ? `Review all remaining ${counts.pending} item${counts.pending === 1 ? "" : "s"} before submitting.`
                    : missingFeedbackCount > 0
                      ? `Add a written reason for the ${missingFeedbackCount} item${missingFeedbackCount === 1 ? "" : "s"} marked as changes requested.`
                      : counts.changes_requested > 0
                        ? "Submitting will mark this project as Needs revision and lock approved fields and rows."
                        : "All fields and student rows approved. Submitting will approve this project."}
            </p>
            {!isPreview && (
              <div className="flex flex-wrap items-center gap-3">
                {isConnected && (
                  <button
                    type="button"
                    disabled={saving || submitting}
                    onClick={() => void sendReview("save_and_exit")}
                    className="inline-flex min-w-36 cursor-pointer items-center justify-center rounded-md border border-grey-mid bg-gallifrey px-4.5 py-3 text-xs font-semibold text-body transition-colors enabled:hover:border-grass enabled:hover:bg-cucumber disabled:cursor-wait disabled:opacity-60"
                  >
                    <span>{saving ? "Saving…" : "Save & Exit"}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => void sendReview("submit")}
                  className="inline-flex min-w-47 cursor-pointer items-center justify-between gap-8 rounded-md border border-grass bg-grass px-4.5 py-3 text-xs font-bold text-gallifrey transition-colors enabled:hover:bg-grass-mid disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <span>{submitting ? "Submitting…" : "Submit feedback"}</span>
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            )}
          </div>
          {error && (
            <p className="mt-3 text-right text-xs font-medium text-red-600" role="alert">
              {error}
            </p>
          )}
        </footer>
      )}
    </main>
  );
}
