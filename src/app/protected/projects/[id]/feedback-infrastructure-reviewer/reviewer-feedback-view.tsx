"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  Beneficiary,
  NarrativeFieldKey,
  ProjectCost,
  ReviewDecision,
  ReviewStatus,
} from "./feedback-data";
import { ReviewTools, SectionHeading, StatusBadge, type BadgeStatus } from "../_shared/review-ui";
import { ProgressSavedBanner } from "../../_components/form-action-bar";

export type FeedbackSubmissionMeta = {
  projectName: string;
  reference: string;
  applicant: string;
  location: string;
  programName?: string;
  submittedOn: string;
  currentRound: number;
  currency?: string;
  fundsNeededBy: string;
  additionalInfo: string;
};

export type NarrativeFieldItem = {
  key: NarrativeFieldKey;
  label: string;
  value: string;
  rows: number;
};

export type ReviewerFeedbackViewProps = {
  projectId?: string;
  submission: FeedbackSubmissionMeta;
  narrativeFields: NarrativeFieldItem[];
  beneficiaries: Beneficiary[];
  costs: ProjectCost[];
  initialDecisions: Record<string, ReviewDecision>;
  readOnly?: boolean;
  statusBanner?: {
    badge: string;
    message: string;
    tone?: "neutral" | "success" | "warning";
  };
};

type ViewMode = "edit" | "preview";
type ReviewKey = string;

const muted = "text-grey-ink";
const fieldClass =
  "w-full rounded-lg border px-3.5 py-3 text-sm leading-[1.55] text-body outline-none transition-colors duration-150 placeholder:text-grey-ink focus:border-grass focus:ring-3 focus:ring-grass/15";

function decisionFor(decisions: Record<string, ReviewDecision>, key: ReviewKey): ReviewDecision {
  return decisions[key] ?? { status: "pending", feedback: "" };
}

function badgeStatusFor(decision: ReviewDecision): BadgeStatus {
  if (decision.locked && decision.status === "approved") return "locked";
  return decision.status;
}

function rowFieldClass(status: ReviewStatus, enabled: boolean) {
  return [
    fieldClass,
    status === "changes_requested"
      ? "border-red-300 bg-red-50 focus:border-red-500 focus:ring-red-500/15"
      : "border-grey-mid bg-gallifrey",
    enabled ? "" : "cursor-default",
  ].join(" ");
}

export function ReviewerFeedbackView({
  projectId,
  submission,
  narrativeFields,
  beneficiaries,
  costs,
  initialDecisions,
  readOnly = false,
  statusBanner,
}: ReviewerFeedbackViewProps) {
  const router = useRouter();
  const isConnected = Boolean(projectId);
  const [mode, setMode] = useState<ViewMode>(readOnly ? "preview" : "edit");
  const [decisions, setDecisions] = useState(initialDecisions);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState("");
  const [submittedOutcome, setSubmittedOutcome] = useState<"needs_revision" | "approved" | null>(
    null,
  );

  const effectiveMode: ViewMode = readOnly || submittedOutcome ? "preview" : mode;
  const isPreview = effectiveMode === "preview";

  function updateDecision(key: ReviewKey, patch: Partial<ReviewDecision>) {
    if (readOnly || submittedOutcome) return;
    setDecisions((current) => {
      const existing = decisionFor(current, key);
      if (existing.locked) return current;
      return {
        ...current,
        [key]: { ...existing, ...patch },
      };
    });
  }

  const reviewKeys = [
    ...narrativeFields.map(({ key }) => key),
    "beneficiaries",
    "costs",
    "fundsNeededBy",
    "additionalInfo",
  ];
  const counts = reviewKeys.reduce(
    (result, key) => {
      result[decisionFor(decisions, key).status] += 1;
      return result;
    },
    { pending: 0, approved: 0, changes_requested: 0 },
  );

  const missingFeedbackCount = reviewKeys.filter((key) => {
    const decision = decisionFor(decisions, key);
    return decision.status === "changes_requested" && decision.feedback.trim().length === 0;
  }).length;

  const canSubmit =
    isConnected &&
    !readOnly &&
    !submittedOutcome &&
    !saving &&
    !submitting &&
    counts.pending === 0 &&
    missingFeedbackCount === 0;

  async function handleSaveAndExit() {
    if (!projectId || readOnly || submittedOutcome || saving || submitting) return;
    if (missingFeedbackCount > 0) {
      setError(
        `Add a written reason for the ${missingFeedbackCount} section${missingFeedbackCount === 1 ? "" : "s"} marked as changes requested before saving.`,
      );
      return;
    }

    setError("");
    setSaving(true);
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/infrastructure-review`,
        {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_and_exit", decisions }),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !result?.ok) {
        setError(result?.error || "Could not save your review progress. Please try again.");
        return;
      }

      setSavedBanner(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Could not save your review progress. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitFeedback() {
    if (!projectId || !canSubmit) return;
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/infrastructure-review`,
        {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decisions }),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        outcome?: "needs_revision" | "approved";
        error?: string;
      } | null;

      if (!response.ok || !result?.ok || !result.outcome) {
        setError(result?.error || "Could not submit review feedback. Please try again.");
        return;
      }

      setSubmittedOutcome(result.outcome);
      router.refresh();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Could not submit review feedback. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const headerPillText = statusBanner
    ? statusBanner.badge
    : isConnected
      ? `Round ${submission.currentRound} · Awaiting review`
      : "Sample data · Not connected";

  if (savedBanner) {
    return <ProgressSavedBanner />;
  }

  return (
    <main className="mx-auto w-full max-w-270 pb-16">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-grey-mid pb-5">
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
              E-ducare / projects / infrastructure / feedback
            </p>
            <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.1] font-bold tracking-[-0.045em]">
              Project Feedback
            </h1>
          </div>
        </div>
        <span className="rounded-full border border-courgette bg-cucumber px-3 py-1.5 text-[10px] font-bold tracking-[0.08em] text-grass-dark uppercase">
          {headerPillText}
        </span>
      </header>

      {submittedOutcome && (
        <aside
          role="status"
          className={`mb-6 rounded-xl border p-4.5 ${
            submittedOutcome === "approved"
              ? "border-grass/40 bg-cucumber text-grass-dark"
              : "border-red-300 bg-red-50 text-red-800"
          }`}
        >
          <p className="text-sm font-bold">
            {submittedOutcome === "approved"
              ? "Project approved"
              : "Changes requested — returned to applicant"}
          </p>
          <p className="mt-1 text-xs leading-relaxed">
            {submittedOutcome === "approved"
              ? `Round ${submission.currentRound} review saved. All sections have been approved.`
              : `Round ${submission.currentRound} review saved. The applicant can now edit the requested sections while approved sections stay locked.`}
          </p>
        </aside>
      )}

      {statusBanner && !submittedOutcome && (
        <aside
          className={`mb-6 rounded-xl border p-4.5 ${
            statusBanner.tone === "success"
              ? "border-grass/40 bg-cucumber text-grass-dark"
              : statusBanner.tone === "warning"
                ? "border-red-300 bg-red-50 text-red-800"
                : "border-grey-mid bg-grey-light text-body"
          }`}
        >
          <p className="text-xs font-semibold leading-relaxed">{statusBanner.message}</p>
        </aside>
      )}

      <section className="mb-6 rounded-xl border border-grey-mid bg-gallifrey p-5.5 sm:p-6.5">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="mb-1.5 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
              {submission.reference} · Infrastructure request
              {submission.programName ? ` · ${submission.programName}` : ""}
            </p>
            <h2 className="max-w-190 text-[clamp(23px,3vw,32px)] leading-[1.16] font-bold tracking-[-0.04em]">
              {submission.projectName}
            </h2>
            <p className="mt-2 text-sm text-grey-ink">
              {submission.applicant}
              {submission.location && (
                <>
                  {" "}
                  <span aria-hidden="true">·</span> {submission.location}
                </>
              )}
            </p>
          </div>
          <div className="min-w-42 rounded-lg bg-grey-light px-4 py-3">
            <p className="text-[10px] font-bold tracking-[0.12em] text-grey-ink uppercase">
              Submitted · Round {submission.currentRound}
            </p>
            <p className="mt-1 text-sm font-semibold">{submission.submittedOn}</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <span className="rounded-md border border-grey-mid bg-grey-light px-2.5 py-1.5 text-[11px] text-body">
            {counts.approved} approved
          </span>
          <span className="rounded-md border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700">
            {counts.changes_requested} changes requested
          </span>
          <span className="rounded-md border border-grey-mid bg-gallifrey px-2.5 py-1.5 text-[11px] text-grey-ink">
            {counts.pending} awaiting review
          </span>
        </div>
      </section>

      {!readOnly && !submittedOutcome && (
        <div className="mb-7 flex justify-end" role="group" aria-label="Feedback form mode">
          <div className="flex gap-2">
            <button
              type="button"
              aria-pressed={mode === "edit"}
              onClick={() => setMode("edit")}
              className={`cursor-pointer rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                mode === "edit"
                  ? "bg-grass text-gallifrey"
                  : "text-grey-ink hover:bg-grey-light hover:text-body"
              }`}
            >
              Edit
            </button>
            <button
              type="button"
              aria-pressed={isPreview}
              onClick={() => setMode("preview")}
              className={`cursor-pointer rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                isPreview
                  ? "bg-grass text-gallifrey"
                  : "text-grey-ink hover:bg-grey-light hover:text-body"
              }`}
            >
              Preview
            </button>
          </div>
        </div>
      )}

      <section aria-label="Infrastructure narrative fields" className="mb-12">
        <div className="grid gap-4">
          {narrativeFields.map((field) => {
            const decision = decisionFor(decisions, field.key);

            return (
              <article
                key={field.key}
                className="rounded-xl border border-grey-mid bg-gallifrey p-4.5 sm:p-5"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={`field-${field.key}`}
                    className="text-base font-semibold tracking-[-0.02em]"
                  >
                    {field.label}
                  </label>
                  <StatusBadge status={badgeStatusFor(decision)} />
                </div>
                <textarea
                  id={`field-${field.key}`}
                  rows={field.rows}
                  value={field.value}
                  readOnly
                  className={`${rowFieldClass(decision.status, false)} resize-y`}
                />
                <ReviewTools
                  decision={decision}
                  mode={effectiveMode}
                  onChange={(patch) => updateDecision(field.key, patch)}
                />
              </article>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="beneficiaries-title" className="mb-12">
        <SectionHeading
          id="beneficiaries-title"
          number="01"
          title="Beneficiaries"
          note="People or households this project will support."
          status={badgeStatusFor(decisionFor(decisions, "beneficiaries"))}
        />
        <div className="overflow-x-auto rounded-xl border border-grey-mid bg-gallifrey">
          {beneficiaries.length === 0 ? (
            <p className="px-4 py-6 text-sm text-grey-ink">No beneficiaries listed.</p>
          ) : (
            <table className="w-full min-w-170 border-collapse text-left">
              <thead className="bg-grey-light">
                <tr className="text-[10px] font-bold tracking-[0.08em] text-grey-ink uppercase">
                  <th scope="col" className="px-3.5 py-3">
                    FirstName
                  </th>
                  <th scope="col" className="px-3.5 py-3">
                    Surname
                  </th>
                  <th scope="col" className="px-3.5 py-3">
                    Additional info
                  </th>
                  <th scope="col" className="px-3.5 py-3">
                    N. family members
                  </th>
                  <th scope="col" className="px-3.5 py-3">
                    Age
                  </th>
                </tr>
              </thead>
              <tbody>
                {beneficiaries.map((beneficiary) => {
                  const fullName = `${beneficiary.firstname} ${beneficiary.surname}`.trim();
                  return (
                    <tr key={beneficiary.id} className="border-t border-grey-mid">
                      <td className="p-2">
                        <input
                          aria-label={`Beneficiary first name, ${fullName}`}
                          value={beneficiary.firstname}
                          readOnly
                          className={rowFieldClass("pending", false)}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Beneficiary surname, ${fullName}`}
                          value={beneficiary.surname}
                          readOnly
                          className={rowFieldClass("pending", false)}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Additional information for ${fullName}`}
                          value={beneficiary.info}
                          readOnly
                          className={rowFieldClass("pending", false)}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Family members for ${fullName}`}
                          type="number"
                          min="1"
                          value={beneficiary.familyMembers}
                          readOnly
                          className={rowFieldClass("pending", false)}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Age for ${fullName}`}
                          type="number"
                          min="0"
                          max="117"
                          value={beneficiary.age}
                          readOnly
                          className={rowFieldClass("pending", false)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="mt-4">
          <ReviewTools
            decision={decisionFor(decisions, "beneficiaries")}
            mode={effectiveMode}
            onChange={(patch) => updateDecision("beneficiaries", patch)}
          />
        </div>
      </section>

      <section aria-labelledby="costs-title" className="mb-12">
        <SectionHeading
          id="costs-title"
          number="02"
          title="Summary of projected costs"
          note="Show how the requested funds would be used."
          status={badgeStatusFor(decisionFor(decisions, "costs"))}
        />
        <p className={`mb-3.5 text-xs leading-relaxed ${muted}`}>
          NRC — non-recurring cost · RC — recurring cost
        </p>
        <div className="overflow-x-auto rounded-xl border border-grey-mid bg-gallifrey">
          {costs.length === 0 ? (
            <p className="px-4 py-6 text-sm text-grey-ink">No projected costs listed.</p>
          ) : (
            <table className="w-full min-w-150 border-collapse text-left">
              <thead className="bg-grey-light">
                <tr className="text-[10px] font-bold tracking-[0.08em] text-grey-ink uppercase">
                  <th scope="col" className="px-3.5 py-3">
                    Description of items required
                  </th>
                  <th scope="col" className="px-3.5 py-3">
                    Amount · {submission.currency ?? "USD"}
                  </th>
                  <th scope="col" className="px-3.5 py-3">
                    NRC / RC
                  </th>
                </tr>
              </thead>
              <tbody>
                {costs.map((cost) => (
                  <tr key={cost.id} className="border-t border-grey-mid">
                    <td className="p-2">
                      <input
                        aria-label={`Cost item description, ${cost.description}`}
                        value={cost.description}
                        readOnly
                        className={rowFieldClass("pending", false)}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        aria-label={`Cost amount for ${cost.description}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={cost.amount}
                        readOnly
                        className={rowFieldClass("pending", false)}
                      />
                    </td>
                    <td className="p-2">
                      <select
                        aria-label={`Cost category for ${cost.description}`}
                        value={cost.category}
                        disabled
                        className={`${rowFieldClass("pending", false)} disabled:cursor-default disabled:opacity-100`}
                      >
                        <option value="NRC">NRC</option>
                        <option value="RC">RC</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="mt-4">
          <ReviewTools
            decision={decisionFor(decisions, "costs")}
            mode={effectiveMode}
            onChange={(patch) => updateDecision("costs", patch)}
          />
        </div>
      </section>

      <section className="mb-8" aria-label="Funds needed by">
        <SimpleReviewField
          label="Funds needed by"
          type="date"
          value={submission.fundsNeededBy}
          decision={decisionFor(decisions, "fundsNeededBy")}
          mode={effectiveMode}
          onReviewChange={(patch) => updateDecision("fundsNeededBy", patch)}
        />
      </section>

      <section className="mb-12" aria-label="Additional information">
        <SimpleReviewField
          label="Additional information"
          type="textarea"
          value={submission.additionalInfo}
          decision={decisionFor(decisions, "additionalInfo")}
          mode={effectiveMode}
          onReviewChange={(patch) => updateDecision("additionalInfo", patch)}
        />
      </section>

      {!readOnly && (
        <footer className="border-t border-grey-mid pt-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className={`max-w-130 text-xs leading-relaxed ${muted}`}>
              {!isConnected
                ? "This is a front-end demonstration. Changes, decisions, and comments are held in page state only; no information is saved or sent."
                : submittedOutcome
                  ? "This review round has been saved."
                  : counts.pending > 0
                    ? `Review all remaining ${counts.pending} section${counts.pending === 1 ? "" : "s"} before submitting.`
                    : missingFeedbackCount > 0
                      ? `Add a written reason for the ${missingFeedbackCount} section${missingFeedbackCount === 1 ? "" : "s"} marked as changes requested.`
                      : counts.changes_requested > 0
                        ? "Submitting will mark this project as Needs revision and lock approved sections."
                        : "All sections approved. Submitting will approve this project."}
            </p>
            {!isPreview && (
              <div className="flex flex-wrap items-center gap-3">
                {isConnected && !submittedOutcome && (
                  <button
                    type="button"
                    disabled={saving || submitting}
                    onClick={() => void handleSaveAndExit()}
                    className="inline-flex min-w-36 cursor-pointer items-center justify-center rounded-md border border-grey-mid bg-gallifrey px-4.5 py-3 text-xs font-semibold text-body transition-colors enabled:hover:border-grass enabled:hover:bg-cucumber disabled:cursor-wait disabled:opacity-60"
                  >
                    <span>{saving ? "Saving…" : "Save & Exit"}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={handleSubmitFeedback}
                  title={!isConnected ? "Submission will be connected in a future step" : undefined}
                  className="inline-flex min-w-47 cursor-pointer items-center justify-between gap-8 rounded-md border border-grass bg-grass px-4.5 py-3 text-xs font-bold text-gallifrey transition-colors enabled:hover:bg-grass-mid disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <span>{submitting ? "Submitting..." : "Submit feedback"}</span>
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            )}
          </div>
          {error && (
            <p className="mt-3 text-right text-xs text-red-600" role="alert">
              {error}
            </p>
          )}
        </footer>
      )}
    </main>
  );
}

function SimpleReviewField({
  label,
  type,
  value,
  decision,
  mode,
  onReviewChange,
}: {
  label: string;
  type: "date" | "textarea";
  value: string;
  decision: ReviewDecision;
  mode: ViewMode;
  onReviewChange: (patch: Partial<ReviewDecision>) => void;
}) {
  const id = label.toLowerCase().replaceAll(" ", "-");
  const control = rowFieldClass(decision.status, false);

  return (
    <article className="rounded-xl border border-grey-mid bg-gallifrey p-4.5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <StatusBadge status={badgeStatusFor(decision)} />
      </div>
      {type === "date" ? (
        <input id={id} type="date" value={value} readOnly className={control} />
      ) : (
        <textarea id={id} rows={4} value={value} readOnly className={`${control} resize-y`} />
      )}
      <ReviewTools decision={decision} mode={mode} onChange={onReviewChange} />
    </article>
  );
}
