"use client";

import { cn } from "cn";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  CURRENCY_META,
  NARRATIVE_FIELD_KEYS,
  SPONSORSHIP_BASE_HEADER_FIELD_KEYS,
  SPONSORSHIP_COST_KEYS,
  SPONSORSHIP_COST_LABELS,
  SPONSORSHIP_HEADER_FIELD_KEYS,
  SPONSORSHIP_HEADER_FIELD_LABELS,
  formatDateDDMMYYYY,
  isAllowedCurrencyInput,
  type NarrativeFieldKey,
  type ProjectCurrency,
  type SponsorshipHeaderFieldKey,
} from "@/lib/project-validation";
import type { SponsorshipStudentRecord } from "@/lib/projects";
import { DateField } from "../../_components/date-field";
import { ProgressSavedBanner } from "../../_components/form-action-bar";
import { ReviewerNote, SectionHeading, StatusBadge, type BadgeStatus } from "../_shared/review-ui";
import type { SponsorshipHeaderMeta } from "../feedback-sponsorship-reviewer/sponsorship-review-data";

export type SponsorshipRevisionViewProps = {
  projectId?: string;
  meta: SponsorshipHeaderMeta;
  students: SponsorshipStudentRecord[];
  headerFeedback: Partial<Record<SponsorshipHeaderFieldKey, string>>;
  studentFeedback: Record<string, string>;
};

const EDITABLE_COST_KEYS = SPONSORSHIP_COST_KEYS;

function normalizeCost(raw: string): string {
  const num = Number(raw);
  return !raw || !Number.isFinite(num) || num === 0 ? "" : raw;
}

function rowTotalLocal(row: SponsorshipStudentRecord): number {
  return EDITABLE_COST_KEYS.reduce((sum, key) => {
    const val = Number(row[key]);
    return sum + (Number.isFinite(val) && val >= 0 ? val : 0);
  }, 0);
}

function formatMoney(amount: number | string, currency: ProjectCurrency): string {
  const val = Number(amount);
  const decimals = CURRENCY_META[currency].decimals;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(val) ? val : 0);
}

function serializeStudent(row: SponsorshipStudentRecord): string {
  return JSON.stringify([
    row.firstname.trim(),
    row.surname.trim(),
    row.schoolName.trim(),
    row.age.trim(),
    row.grade.trim(),
    row.nextGradeDate.trim(),
    row.siblingsTotal.trim(),
    row.siblingsAtCanaan.trim(),
    row.isBoarding,
    ...EDITABLE_COST_KEYS.map((key) => {
      const n = Number(row[key]);
      return Number.isFinite(n) ? n.toFixed(2) : "0.00";
    }),
  ]);
}

function badgeStatusFor(editable: boolean, updated: boolean): BadgeStatus {
  if (!editable) return "locked";
  return updated ? "updated" : "changes_requested";
}

const TOTAL_TABLE_COLS = 10 + EDITABLE_COST_KEYS.length + 2;

export function SponsorshipRevisionView({
  projectId,
  meta,
  students: initialStudents,
  headerFeedback,
  studentFeedback,
}: SponsorshipRevisionViewProps) {
  const router = useRouter();
  const isConnected = Boolean(projectId);

  const initialHeader: Record<SponsorshipHeaderFieldKey, string> = {
    title: meta.title,
    location: meta.location,
    projectDurationMonths: meta.projectDurationMonths ? String(meta.projectDurationMonths) : "",
    situation: meta.situation,
    risk: meta.risk,
    goal: meta.goal,
    mission: meta.mission,
    change: meta.change,
    sustainability: meta.sustainability,
  };

  const [headerValues, setHeaderValues] = useState(initialHeader);
  const [students, setStudents] = useState<SponsorshipStudentRecord[]>(() =>
    initialStudents.map((s) => {
      const copy = { ...s };
      for (const key of EDITABLE_COST_KEYS) {
        copy[key] = normalizeCost(s[key]);
      }
      return copy;
    }),
  );
  const [deletedStudentIds, setDeletedStudentIds] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const currencyMeta = CURRENCY_META[meta.currency];
  const initialStudentMap = new Map(initialStudents.map((s) => [s.id, serializeStudent(s)]));

  const isHeaderFlagged = (key: SponsorshipHeaderFieldKey) =>
    Object.prototype.hasOwnProperty.call(headerFeedback, key);
  const isStudentFlagged = (id: string) =>
    Object.prototype.hasOwnProperty.call(studentFeedback, id);

  const headerEdited: Record<SponsorshipHeaderFieldKey, boolean> = {
    title:
      headerValues.title.trim().length > 0 &&
      headerValues.title.trim() !== initialHeader.title.trim(),
    location: headerValues.location.trim() !== initialHeader.location.trim(),
    projectDurationMonths:
      headerValues.projectDurationMonths.trim().length > 0 &&
      Number(headerValues.projectDurationMonths) >= 1 &&
      headerValues.projectDurationMonths.trim() !== initialHeader.projectDurationMonths.trim(),
    situation:
      headerValues.situation.trim().length > 0 &&
      headerValues.situation.trim() !== initialHeader.situation.trim(),
    risk:
      headerValues.risk.trim().length > 0 &&
      headerValues.risk.trim() !== initialHeader.risk.trim(),
    goal:
      headerValues.goal.trim().length > 0 &&
      headerValues.goal.trim() !== initialHeader.goal.trim(),
    mission:
      headerValues.mission.trim().length > 0 &&
      headerValues.mission.trim() !== initialHeader.mission.trim(),
    change:
      headerValues.change.trim().length > 0 &&
      headerValues.change.trim() !== initialHeader.change.trim(),
    sustainability:
      headerValues.sustainability.trim().length > 0 &&
      headerValues.sustainability.trim() !== initialHeader.sustainability.trim(),
  };

  const flaggedHeaders = SPONSORSHIP_HEADER_FIELD_KEYS.filter(isHeaderFlagged);
  const flaggedStudents = initialStudents.filter((s) => isStudentFlagged(s.id));

  const isStudentResolved = (id: string): boolean => {
    if (deletedStudentIds.has(id)) return true;
    const current = students.find((s) => s.id === id);
    if (!current) return false;
    return serializeStudent(current) !== initialStudentMap.get(id);
  };

  const resolvedHeaderCount = flaggedHeaders.filter((key) => headerEdited[key]).length;
  const resolvedStudentCount = flaggedStudents.filter((s) => isStudentResolved(s.id)).length;
  const totalFlagged = flaggedHeaders.length + flaggedStudents.length;
  const totalResolved = resolvedHeaderCount + resolvedStudentCount;
  const allFlaggedResolved = totalFlagged > 0 && totalResolved === totalFlagged;

  function updateStudent(id: string, patch: Partial<SponsorshipStudentRecord>) {
    if (!isStudentFlagged(id)) return;
    setStudents((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function deleteRejectedStudent(id: string) {
    if (!isStudentFlagged(id)) return;
    setDeletedStudentIds((prev) => new Set(prev).add(id));
  }

  function restoreDeletedStudent(id: string) {
    setDeletedStudentIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  function buildPayload(action?: "save_and_exit") {
    const payload: Record<string, unknown> = action ? { action } : {};
    if (isHeaderFlagged("title")) payload.title = headerValues.title.trim();
    if (isHeaderFlagged("location")) payload.location = headerValues.location.trim();
    if (isHeaderFlagged("projectDurationMonths")) {
      payload.projectDurationMonths = headerValues.projectDurationMonths.trim();
    }
    for (const key of NARRATIVE_FIELD_KEYS) {
      if (isHeaderFlagged(key)) {
        payload[key] = headerValues[key].trim();
      }
    }
    payload.deletedStudentIds = [...deletedStudentIds];
    payload.students = students
      .filter((s) => isStudentFlagged(s.id) && !deletedStudentIds.has(s.id))
      .map((s) => ({
        id: s.id,
        firstname: s.firstname.trim(),
        surname: s.surname.trim(),
        schoolName: s.schoolName.trim(),
        age: s.age.trim(),
        grade: s.grade.trim(),
        nextGradeDate: s.nextGradeDate.trim(),
        siblingsTotal: s.siblingsTotal.trim(),
        siblingsAtCanaan: s.siblingsAtCanaan.trim(),
        isBoarding: s.isBoarding,
        costSchoolFee: s.costSchoolFee,
        costUniformClothes: s.costUniformClothes,
        costGirlsNeeds: s.costGirlsNeeds,
        costHealthInsurance: s.costHealthInsurance,
        costStationaryBooks: s.costStationaryBooks,
        costTransportation: s.costTransportation,
        costPocketMoney: s.costPocketMoney,
        costNationalExams: s.costNationalExams,
        costFood: s.costFood,
        costCare: s.costCare,
        costOther: s.costOther,
      }));
    return payload;
  }

  async function sendRevision(action: "save_and_exit" | "submit") {
    setError("");
    if (action === "submit" && !allFlaggedResolved) return;

    if (!projectId) {
      if (action === "save_and_exit") setSavedBanner(true);
      else setSubmitted(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (action === "save_and_exit") setSaving(true);
    else setSubmitting(true);

    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/sponsorship-revise`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            buildPayload(action === "save_and_exit" ? "save_and_exit" : undefined),
          ),
        },
      );
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !result?.ok) {
        setError(result?.error || "Could not save your revision. Please try again.");
        return;
      }

      if (action === "save_and_exit") {
        setSavedBanner(true);
      } else {
        setSubmitted(true);
        router.refresh();
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Could not save your revision. Please try again.");
    } finally {
      setSaving(false);
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendRevision("submit");
  }

  if (savedBanner) {
    return <ProgressSavedBanner />;
  }

  if (submitted) {
    return (
      <main className="mx-auto w-full max-w-165 py-16">
        <section className="rounded-xl border border-grey-mid bg-gallifrey p-8">
          <div
            className="mb-6 grid size-14 place-items-center rounded-full border border-grass bg-cucumber text-2xl font-bold text-grass-dark"
            aria-hidden="true"
          >
            ✓
          </div>
          <p className="text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            Resubmitted for review
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-0.04em] text-body">
            Your revisions have been submitted.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-grey-ink">
            Updated fields and student rows have been sent back for the next review round.
            Previously approved rows remained locked.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <Link
              href="/protected"
              className="inline-flex items-center gap-2 rounded-[3px] border border-grass bg-grass px-5 py-3 text-xs font-bold text-gallifrey hover:bg-grass-mid"
            >
              Go to Dashboard →
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const headerInputClass = (editable: boolean, updated: boolean) =>
    cn(
      "block min-h-11 w-full rounded-lg border px-3.5 py-2 text-sm text-body outline-none transition-colors",
      !editable
        ? "cursor-default border-grey-mid bg-grey-light text-body"
        : updated
          ? "border-grass bg-gallifrey focus:ring-3 focus:ring-grass/15"
          : "border-red-300 bg-red-50 focus:border-red-500 focus:ring-3 focus:ring-red-500/15",
    );

  const cellInputClass = (editable: boolean, updated: boolean) =>
    cn(
      "min-h-12 w-full px-3 py-2 text-sm text-body outline-none transition-colors",
      !editable
        ? "cursor-default bg-grey-light/70 text-grey-ink"
        : updated
          ? "bg-gallifrey focus:bg-cucumber/30"
          : "bg-red-50/60 focus:bg-red-50",
    );

  return (
    <main className="mx-auto w-full max-w-310 space-y-8 pb-16">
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
              E-ducare / projects / sponsorship / revision
            </p>
            <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.1] font-bold tracking-[-0.045em]">
              Revise Sponsorship Request
            </h1>
          </div>
        </div>
        <span className="rounded-full border border-red-300 bg-red-50 px-3 py-1.5 text-[10px] font-bold tracking-[0.08em] text-red-700 uppercase">
          {isConnected ? `Round ${meta.currentRound} · Needs revision` : "Demo · Needs revision"}
        </span>
      </header>

      {/* Progress summary + quick-jump chips */}
      <section className="rounded-xl border border-grey-mid bg-gallifrey p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-60 flex-1">
            <h2 className="text-xl font-bold tracking-[-0.03em] text-body">{meta.title}</h2>
            <p className="mt-1 text-xs text-grey-ink">
              {totalResolved} of {totalFlagged} requested items updated
            </p>
            <div className="mt-2.5 h-2 w-full max-w-md overflow-hidden rounded-full bg-grey-light">
              <div
                className="h-full rounded-full bg-grass transition-all duration-300"
                style={{ width: `${totalFlagged ? (totalResolved / totalFlagged) * 100 : 0}%` }}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {flaggedHeaders.map((key) => {
              const done = headerEdited[key];
              return (
                <a
                  key={key}
                  href={`#header-${key}`}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold",
                    done
                      ? "border-grass/30 bg-cucumber text-grass-dark"
                      : "border-red-300 bg-red-50 text-red-700",
                  )}
                >
                  {SPONSORSHIP_HEADER_FIELD_LABELS[key]} {done ? "✓" : "· Pending"}
                </a>
              );
            })}
            {flaggedStudents.map((student) => {
              const rowNum = initialStudents.findIndex((s) => s.id === student.id) + 1;
              const done = isStudentResolved(student.id);
              const deleted = deletedStudentIds.has(student.id);
              return (
                <a
                  key={student.id}
                  href={`#student-row-${student.id}`}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold",
                    done
                      ? "border-grass/30 bg-cucumber text-grass-dark"
                      : "border-red-300 bg-red-50 text-red-700",
                  )}
                >
                  Row #{rowNum} ({student.firstname || "Student"}){" "}
                  {deleted ? "· Removed" : done ? "✓" : "· Pending"}
                </a>
              );
            })}
          </div>
        </div>
      </section>

      <form noValidate onSubmit={handleSubmit} className="space-y-10">
        {/* Header fields */}
        <section aria-labelledby="revision-header-fields">
          <SectionHeading
            id="revision-header-fields"
            number="01"
            title="Project Header Fields"
            note="Approved fields and currency are locked. Update only the fields marked Changes requested."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SPONSORSHIP_BASE_HEADER_FIELD_KEYS.map((key) => {
              const editable = isHeaderFlagged(key);
              const updated = headerEdited[key];
              return (
                <article
                  key={key}
                  id={`header-${key}`}
                  className="scroll-mt-6 rounded-xl border border-grey-mid bg-gallifrey p-4"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor={`rev-${key}`}
                      className="text-xs font-semibold tracking-tight text-body"
                    >
                      {SPONSORSHIP_HEADER_FIELD_LABELS[key]}
                    </label>
                    <StatusBadge status={badgeStatusFor(editable, updated)} />
                  </div>
                  {editable && <ReviewerNote feedback={headerFeedback[key]} />}
                  <input
                    id={`rev-${key}`}
                    type={key === "projectDurationMonths" ? "number" : "text"}
                    min={key === "projectDurationMonths" ? "1" : undefined}
                    step={key === "projectDurationMonths" ? "1" : undefined}
                    value={headerValues[key]}
                    readOnly={!editable}
                    onChange={(event) =>
                      setHeaderValues((prev) => ({ ...prev, [key]: event.target.value }))
                    }
                    className={headerInputClass(editable, updated)}
                  />
                </article>
              );
            })}

            {/* Currency is always locked after submit */}
            <article className="rounded-xl border border-grey-mid bg-grey-light/60 p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold tracking-tight text-body">Currency</p>
                <span className="inline-flex items-center rounded-full border border-grey-mid bg-gallifrey px-2 py-0.5 text-[10px] font-bold text-grey-ink">
                  Locked
                </span>
              </div>
              <p className="flex min-h-11 items-center rounded-lg border border-grey-mid bg-grey-light px-3.5 text-sm font-medium text-grey-ink">
                {CURRENCY_META[meta.currency].label}
              </p>
            </article>
          </div>
        </section>

        {/* Narrative Overview Fields */}
        <section aria-labelledby="revision-narrative-fields">
          <SectionHeading
            id="revision-narrative-fields"
            number="02"
            title="Project Overview"
            note="Approved sections are locked. Update only the fields marked Changes requested."
          />
          <div className="space-y-4">
            {NARRATIVE_FIELD_KEYS.map((key: NarrativeFieldKey) => {
              const editable = isHeaderFlagged(key);
              const updated = headerEdited[key];
              const rows = key === "mission" || key === "sustainability" ? 4 : 3;
              return (
                <article
                  key={key}
                  id={`header-${key}`}
                  className="scroll-mt-6 rounded-xl border border-grey-mid bg-gallifrey p-5"
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={`rev-${key}`}
                      className="text-sm font-semibold tracking-tight text-body"
                    >
                      {SPONSORSHIP_HEADER_FIELD_LABELS[key]}
                    </label>
                    <StatusBadge status={badgeStatusFor(editable, updated)} />
                  </div>
                  {editable && <ReviewerNote feedback={headerFeedback[key]} />}
                  <textarea
                    id={`rev-${key}`}
                    rows={rows}
                    value={headerValues[key]}
                    readOnly={!editable}
                    onChange={(event) =>
                      setHeaderValues((prev) => ({ ...prev, [key]: event.target.value }))
                    }
                    className={cn(headerInputClass(editable, updated), "min-h-22 resize-y py-3")}
                  />
                </article>
              );
            })}
          </div>
        </section>

        {/* Sponsored Students Table with Inline Rejection Callout Row Below Each Rejected Row */}
        <section aria-labelledby="revision-students-table">
          <SectionHeading
            id="revision-students-table"
            number="03"
            title={`Sponsored Students (${students.length - deletedStudentIds.size})`}
            note="Edit or delete rejected rows below. Approved rows are locked; new rows cannot be added during revision."
          />

          <div className="overflow-x-auto rounded-xl border border-grey-mid bg-gallifrey">
            <table className="w-max min-w-full border-separate border-spacing-0">
              <thead>
                <tr className="bg-grey-light text-[10px] font-semibold tracking-[0.07em] text-grey-ink uppercase">
                  <th className="border-r border-b border-grey-mid px-3 py-3 text-center">#</th>
                  <th className="min-w-34 border-r border-b border-grey-mid px-3 py-3 text-left">
                    First Name
                  </th>
                  <th className="min-w-34 border-r border-b border-grey-mid px-3 py-3 text-left">
                    Surname
                  </th>
                  <th className="min-w-44 border-r border-b border-grey-mid px-3 py-3 text-left">
                    School
                  </th>
                  <th className="min-w-20 border-r border-b border-grey-mid px-3 py-3 text-left">
                    Age
                  </th>
                  <th className="min-w-40 border-r border-b border-grey-mid px-3 py-3 text-left">
                    Grade
                  </th>
                  <th className="min-w-34 border-r border-b border-grey-mid px-3 py-3 text-left">
                    Next Grade
                  </th>
                  <th className="min-w-24 border-r border-b border-grey-mid px-3 py-3 text-left">
                    Sib. Total
                  </th>
                  <th className="min-w-24 border-r border-b border-grey-mid px-3 py-3 text-left">
                    Sib. Canaan
                  </th>
                  <th className="min-w-24 border-r border-b border-grey-mid px-3 py-3 text-center">
                    Boarding
                  </th>
                  {EDITABLE_COST_KEYS.map((key) => (
                    <th
                      key={key}
                      className="min-w-30 border-r border-b border-grey-mid px-3 py-3 text-right"
                    >
                      {SPONSORSHIP_COST_LABELS[key]}
                    </th>
                  ))}
                  <th className="min-w-32 border-r border-b border-grey-mid px-3 py-3 text-right">
                    Total ({meta.currency})
                  </th>
                  <th className="sticky right-0 z-10 min-w-40 border-b border-l border-grey-mid bg-grey-light px-3 py-3 text-center shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                    Status / Action
                  </th>
                </tr>
              </thead>

              <tbody>
                {students.map((student, index) => {
                  const editable = isStudentFlagged(student.id);
                  const deleted = deletedStudentIds.has(student.id);
                  const updated = isStudentResolved(student.id);
                  const rowTotal = rowTotalLocal(student);

                  if (deleted) {
                    return (
                      <tr
                        key={student.id}
                        id={`student-row-${student.id}`}
                        className="bg-grey-light/60"
                      >
                        <td
                          colSpan={TOTAL_TABLE_COLS - 1}
                          className="border-b border-grey-mid px-4 py-3 text-xs text-grey-ink italic"
                        >
                          Row #{index + 1} ({student.firstname} {student.surname}) marked for
                          removal on save/resubmit.
                        </td>
                        <td className="sticky right-0 z-10 border-b border-l border-grey-mid bg-grey-light px-3 py-3 text-center shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                          <button
                            type="button"
                            onClick={() => restoreDeletedStudent(student.id)}
                            className="cursor-pointer rounded-md border border-grey-mid bg-gallifrey px-2.5 py-1 text-[11px] font-semibold text-body hover:border-grass hover:bg-cucumber"
                          >
                            Undo remove
                          </button>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <FragmentRow
                      key={student.id}
                      student={student}
                      index={index}
                      editable={editable}
                      updated={updated}
                      currency={meta.currency}
                      currencyStep={currencyMeta.step}
                      currencyPlaceholder={currencyMeta.placeholder}
                      rowTotal={rowTotal}
                      feedback={studentFeedback[student.id]}
                      cellInputClass={cellInputClass(editable, updated)}
                      onChange={(patch) => updateStudent(student.id, patch)}
                      onDelete={() => deleteRejectedStudent(student.id)}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="border-t border-grey-mid pt-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-135 text-xs leading-relaxed text-grey-ink">
              {allFlaggedResolved
                ? "All requested items have been addressed. You can resubmit for review."
                : `Update or remove all ${totalFlagged} requested items (${totalFlagged - totalResolved} remaining) before resubmitting.`}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {isConnected && (
                <button
                  type="button"
                  disabled={saving || submitting}
                  onClick={() => void sendRevision("save_and_exit")}
                  className="inline-flex min-w-36 cursor-pointer items-center justify-center rounded-md border border-grey-mid bg-gallifrey px-4.5 py-3 text-xs font-semibold text-body transition-colors enabled:hover:border-grass enabled:hover:bg-cucumber disabled:cursor-wait disabled:opacity-60"
                >
                  <span>{saving ? "Saving…" : "Save & Exit"}</span>
                </button>
              )}
              <button
                type="submit"
                disabled={!allFlaggedResolved || saving || submitting}
                className={cn(
                  "inline-flex min-w-52 items-center justify-between gap-8 rounded-md border px-4.5 py-3 text-xs font-bold transition-colors",
                  allFlaggedResolved && !saving && !submitting
                    ? "cursor-pointer border-grass bg-grass text-gallifrey hover:bg-grass-mid"
                    : "cursor-not-allowed border-grey-mid bg-grey-mid text-body",
                )}
              >
                <span>{submitting ? "Submitting…" : "Resubmit for review"}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
          {error && (
            <p className="mt-3 text-right text-xs font-medium text-red-600" role="alert">
              {error}
            </p>
          )}
        </footer>
      </form>
    </main>
  );
}

function FragmentRow({
  student,
  index,
  editable,
  updated,
  currency,
  currencyStep,
  currencyPlaceholder,
  rowTotal,
  feedback,
  cellInputClass,
  onChange,
  onDelete,
}: {
  student: SponsorshipStudentRecord;
  index: number;
  editable: boolean;
  updated: boolean;
  currency: ProjectCurrency;
  currencyStep: string;
  currencyPlaceholder: string;
  rowTotal: number;
  feedback?: string;
  cellInputClass: string;
  onChange: (patch: Partial<SponsorshipStudentRecord>) => void;
  onDelete: () => void;
}) {
  return (
    <>
      <tr id={`student-row-${student.id}`} className="scroll-mt-6">
        <td
          className={cn(
            "border-r border-b border-grey-mid px-3 py-2 text-center text-xs font-semibold text-grey-ink",
            editable ? (updated ? "bg-cucumber/30" : "bg-red-50/70") : "bg-grey-light/70",
          )}
        >
          {index + 1}
        </td>
        <td className="border-r border-b border-grey-mid p-0">
          <input
            aria-label={`Row ${index + 1} first name`}
            readOnly={!editable}
            value={student.firstname}
            onChange={(e) => onChange({ firstname: e.target.value })}
            className={cellInputClass}
          />
        </td>
        <td className="border-r border-b border-grey-mid p-0">
          <input
            aria-label={`Row ${index + 1} surname`}
            readOnly={!editable}
            value={student.surname}
            onChange={(e) => onChange({ surname: e.target.value })}
            className={cellInputClass}
          />
        </td>
        <td className="border-r border-b border-grey-mid p-0">
          <input
            aria-label={`Row ${index + 1} school name`}
            readOnly={!editable}
            value={student.schoolName}
            onChange={(e) => onChange({ schoolName: e.target.value })}
            className={cellInputClass}
          />
        </td>
        <td className="border-r border-b border-grey-mid p-0">
          <input
            aria-label={`Row ${index + 1} age`}
            type="number"
            min="1"
            max="115"
            readOnly={!editable}
            value={student.age}
            onChange={(e) => onChange({ age: e.target.value })}
            className={cn(cellInputClass, "tabular-nums")}
          />
        </td>
        <td className="border-r border-b border-grey-mid p-0">
          <input
            aria-label={`Row ${index + 1} grade`}
            type="number"
            min="0"
            step="1"
            readOnly={!editable}
            value={student.grade}
            onChange={(e) => onChange({ grade: e.target.value })}
            className={cn(cellInputClass, "tabular-nums")}
          />
        </td>
        <td className="border-r border-b border-grey-mid p-0">
          {editable ? (
            <DateField
              compact
              name={`rev-next-grade-${student.id}`}
              label={`Row ${index + 1} going to next grade`}
              value={student.nextGradeDate}
              onChange={(value) => onChange({ nextGradeDate: value })}
            />
          ) : (
            <span className="block px-3 py-2 text-sm text-grey-ink tabular-nums">
              {formatDateDDMMYYYY(student.nextGradeDate) || "—"}
            </span>
          )}
        </td>
        <td className="border-r border-b border-grey-mid p-0">
          <input
            aria-label={`Row ${index + 1} siblings in total`}
            type="number"
            min="0"
            step="1"
            readOnly={!editable}
            value={student.siblingsTotal}
            onChange={(e) => onChange({ siblingsTotal: e.target.value })}
            className={cn(cellInputClass, "tabular-nums")}
          />
        </td>
        <td className="border-r border-b border-grey-mid p-0">
          <input
            aria-label={`Row ${index + 1} siblings at Canaan`}
            type="number"
            min="0"
            step="1"
            readOnly={!editable}
            value={student.siblingsAtCanaan}
            onChange={(e) => onChange({ siblingsAtCanaan: e.target.value })}
            className={cn(cellInputClass, "tabular-nums")}
          />
        </td>
        <td className="border-r border-b border-grey-mid px-2 text-center">
          <button
            type="button"
            disabled={!editable}
            onClick={() => onChange({ isBoarding: !student.isBoarding })}
            className={cn(
              "inline-flex h-7 w-16 items-center justify-center rounded-full border text-xs font-semibold",
              student.isBoarding
                ? "border-grass bg-cucumber text-grass-dark"
                : "border-grey-mid bg-grey-light text-grey-ink",
              editable ? "cursor-pointer" : "cursor-default opacity-70",
            )}
          >
            {student.isBoarding ? "Yes" : "No"}
          </button>
        </td>
        {EDITABLE_COST_KEYS.map((key) => (
          <td key={key} className="border-r border-b border-grey-mid p-0">
            <input
              aria-label={`Row ${index + 1} ${SPONSORSHIP_COST_LABELS[key]}`}
              type="number"
              inputMode="decimal"
              min="0"
              step={currencyStep}
              placeholder={currencyPlaceholder}
              readOnly={!editable}
              value={student[key]}
              onChange={(e) => {
                if (!isAllowedCurrencyInput(e.target.value)) return;
                onChange({ [key]: e.target.value });
              }}
              className={cn(cellInputClass, "text-right tabular-nums")}
            />
          </td>
        ))}
        <td className="border-r border-b border-grey-mid bg-grey-light/40 px-3 text-right text-sm font-bold text-body tabular-nums">
          {formatMoney(rowTotal, currency)}
        </td>
        <td className="sticky right-0 z-10 border-b border-l border-grey-mid bg-gallifrey px-2.5 py-2 text-center shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.08)]">
          <div className="flex flex-col items-center gap-1.5">
            <StatusBadge status={badgeStatusFor(editable, updated)} />
            {editable && (
              <button
                type="button"
                onClick={onDelete}
                className="cursor-pointer text-[11px] font-semibold text-red-600 hover:underline"
              >
                Delete row
              </button>
            )}
          </div>
        </td>
      </tr>

      {/* Inline rejection feedback row immediately below the rejected student row */}
      {editable && feedback && (
        <tr>
          <td
            colSpan={TOTAL_TABLE_COLS}
            className="border-b border-red-200 bg-red-50/90 px-4 py-2.5"
          >
            <div className="flex items-start gap-2.5 border-l-2 border-red-500 pl-3">
              <p className="text-xs leading-relaxed text-red-800">
                <span className="font-bold">Reviewer feedback for Row #{index + 1}:</span>{" "}
                {feedback}
              </p>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
