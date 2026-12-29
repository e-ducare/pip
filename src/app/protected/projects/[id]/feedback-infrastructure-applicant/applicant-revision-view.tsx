"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type {
  Beneficiary,
  NarrativeFieldKey,
  ProjectCost,
} from "../feedback-infrastructure-reviewer/feedback-data";
import type {
  FeedbackSubmissionMeta,
  NarrativeFieldItem,
} from "../feedback-infrastructure-reviewer/reviewer-feedback-view";
import { ReviewerNote, SectionHeading, StatusBadge, type BadgeStatus } from "../_shared/review-ui";
import { areBeneficiariesEdited, areCostsEdited, isTextEdited } from "../_shared/revision-helpers";
import { ProgressSavedBanner } from "../../_components/form-action-bar";
import { DateField } from "../../new/infrastructure-form";

type RevisionFieldKey =
  | NarrativeFieldKey
  | "beneficiaries"
  | "costs"
  | "fundsNeededBy"
  | "additionalInfo";

export type ApplicantRevisionViewProps = {
  projectId?: string;
  submission: FeedbackSubmissionMeta;
  narrativeFields: NarrativeFieldItem[];
  beneficiaries: Beneficiary[];
  costs: ProjectCost[];
  reviewerFeedback: Record<string, string>;
};

const fieldClass =
  "w-full rounded-lg border px-3.5 py-3 text-sm leading-[1.55] text-body outline-none transition-colors duration-150 placeholder:text-grey-ink focus:border-grass focus:ring-3 focus:ring-grass/15";
const muted = "text-grey-ink";

function controlClass(editable: boolean, updated: boolean) {
  if (!editable) {
    return `${fieldClass} cursor-default border-grey-mid bg-grey-light text-body`;
  }
  if (updated) {
    return `${fieldClass} border-grass bg-gallifrey focus:border-grass focus:ring-grass/15`;
  }
  return `${fieldClass} border-red-300 bg-red-50 focus:border-red-500 focus:ring-red-500/15`;
}

function sectionBadgeStatus(editable: boolean, updated: boolean): BadgeStatus {
  if (!editable) return "locked";
  return updated ? "updated" : "changes_requested";
}

function buildNarrativeMap(fields: NarrativeFieldItem[]): Record<NarrativeFieldKey, string> {
  return Object.fromEntries(fields.map((field) => [field.key, field.value])) as Record<
    NarrativeFieldKey,
    string
  >;
}

export function ApplicantRevisionView({
  projectId,
  submission,
  narrativeFields,
  beneficiaries: initialBeneficiaries,
  costs: initialCosts,
  reviewerFeedback,
}: ApplicantRevisionViewProps) {
  const router = useRouter();
  const isConnected = Boolean(projectId);

  const initialNarratives = buildNarrativeMap(narrativeFields);
  const [narrative, setNarrative] = useState<Record<NarrativeFieldKey, string>>(() => ({
    ...initialNarratives,
  }));
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>(() =>
    initialBeneficiaries.map((person) => ({ ...person })),
  );
  const [costs, setCosts] = useState<ProjectCost[]>(() =>
    initialCosts.map((cost) => ({ ...cost })),
  );
  const [fundsNeededBy, setFundsNeededBy] = useState(submission.fundsNeededBy);
  const [dateError, setDateError] = useState("");
  const [additionalInfo, setAdditionalInfo] = useState(submission.additionalInfo);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const sectionMeta: { key: RevisionFieldKey; label: string }[] = [
    ...narrativeFields.map((field) => ({ key: field.key, label: field.label })),
    { key: "beneficiaries", label: "Beneficiaries" },
    { key: "costs", label: "Summary of projected costs" },
    { key: "fundsNeededBy", label: "Funds needed by" },
    { key: "additionalInfo", label: "Additional information" },
  ];

  const needsRevision = (key: RevisionFieldKey) =>
    Object.prototype.hasOwnProperty.call(reviewerFeedback, key);

  const sectionEdited: Record<RevisionFieldKey, boolean> = {
    situation: isTextEdited(narrative.situation, initialNarratives.situation),
    risk: isTextEdited(narrative.risk, initialNarratives.risk),
    goal: isTextEdited(narrative.goal, initialNarratives.goal),
    mission: isTextEdited(narrative.mission, initialNarratives.mission),
    change: isTextEdited(narrative.change, initialNarratives.change),
    sustainability: isTextEdited(narrative.sustainability, initialNarratives.sustainability),
    beneficiaries: areBeneficiariesEdited(beneficiaries, initialBeneficiaries),
    costs: areCostsEdited(costs, initialCosts),
    fundsNeededBy: fundsNeededBy.trim().length > 0 && fundsNeededBy !== submission.fundsNeededBy,
    additionalInfo: isTextEdited(additionalInfo, submission.additionalInfo, false),
  };

  const requestedSections = sectionMeta.filter((section) => needsRevision(section.key));
  const updatedCount = requestedSections.filter((section) => sectionEdited[section.key]).length;
  const allRequestedEdited =
    requestedSections.length > 0 && updatedCount === requestedSections.length;

  function updateBeneficiary(id: string, patch: Partial<Beneficiary>) {
    setBeneficiaries((current) =>
      current.map((person) => (person.id === id ? { ...person, ...patch } : person)),
    );
  }

  function updateCost(id: string, patch: Partial<ProjectCost>) {
    setCosts((current) => current.map((cost) => (cost.id === id ? { ...cost, ...patch } : cost)));
  }

  function removeRow<T extends { id: string }>(rows: T[], id: string, update: (next: T[]) => void) {
    if (rows.length > 1) update(rows.filter((row) => row.id !== id));
  }

  function resetDemo() {
    setNarrative({ ...initialNarratives });
    setBeneficiaries(initialBeneficiaries.map((person) => ({ ...person })));
    setCosts(initialCosts.map((cost) => ({ ...cost })));
    setFundsNeededBy(submission.fundsNeededBy);
    setDateError("");
    setAdditionalInfo(submission.additionalInfo);
    setError("");
    setSubmitted(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function buildPayload(action?: "save_and_exit") {
    const payload: Record<string, unknown> = action ? { action } : {};
    for (const field of narrativeFields) {
      if (needsRevision(field.key)) {
        payload[field.key] = narrative[field.key].trim();
      }
    }
    if (needsRevision("beneficiaries")) {
      payload.beneficiaries = beneficiaries.map((person) => ({
        firstname: person.firstname.trim(),
        surname: person.surname.trim(),
        info: person.info.trim(),
        familyMembers: person.familyMembers.trim(),
        age: person.age.trim(),
      }));
    }
    if (needsRevision("costs")) {
      payload.costs = costs.map((cost) => ({
        description: cost.description.trim(),
        amount: cost.amount.trim(),
        category: cost.category,
      }));
    }
    if (needsRevision("fundsNeededBy")) {
      payload.fundsNeededBy = fundsNeededBy;
    }
    if (needsRevision("additionalInfo")) {
      payload.additionalInfo = additionalInfo.trim();
    }
    return payload;
  }

  async function handleSaveAndExit() {
    if (!projectId || saving || submitting) return;
    setError("");
    setSaving(true);
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/infrastructure-revise`,
        {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload("save_and_exit")),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !result?.ok) {
        setError(result?.error || "Could not save your revision progress. Please try again.");
        return;
      }

      setSavedBanner(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Could not save your revision progress. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!event.currentTarget.reportValidity()) return;
    if (needsRevision("fundsNeededBy") && !fundsNeededBy) {
      setDateError("Select the date by which the funds are needed.");
      return;
    }
    if (!allRequestedEdited) return;

    if (!projectId) {
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const payload = buildPayload();

    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/infrastructure-revise`,
        {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !result?.ok) {
        setError(result?.error || "Could not submit your revision. Please try again.");
        return;
      }

      setSubmitted(true);
      router.refresh();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Could not submit your revision. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const headerPillText = isConnected
    ? `Round ${submission.currentRound} · Needs revision`
    : "Demo · Not connected";

  if (savedBanner) {
    return <ProgressSavedBanner />;
  }

  if (submitted) {
    return (
      <main className="mx-auto w-full max-w-270 pb-16">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-grey-mid pb-5">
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
                E-ducare / projects / infrastructure / revision
              </p>
              <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.1] font-bold tracking-[-0.045em]">
                Revise Project Request
              </h1>
            </div>
          </div>
          <span className="rounded-full border border-courgette bg-cucumber px-3 py-1.5 text-[10px] font-bold tracking-[0.08em] text-grass-dark uppercase">
            {isConnected ? `Round ${submission.currentRound + 1} · Resubmitted` : headerPillText}
          </span>
        </header>

        <section className="max-w-155 rounded-xl border border-grey-mid bg-gallifrey p-7 sm:p-9">
          <div
            className="mb-6 grid size-14 place-items-center rounded-full border border-grass bg-cucumber text-2xl font-bold text-grass-dark"
            aria-hidden="true"
          >
            ✓
          </div>
          <p className="mb-2 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            {submission.reference} · Revision submitted
          </p>
          <h2 className="text-[clamp(28px,5vw,42px)] leading-[1.1] font-bold tracking-[-0.04em]">
            Your updates were submitted.
          </h2>
          <p className="mt-3.5 text-sm leading-[1.6] text-grey-ink">
            All {requestedSections.length} requested sections for{" "}
            <span className="font-semibold text-body">{submission.projectName}</span> have been
            updated. Previously approved sections remained locked.
          </p>
          {!isConnected && (
            <>
              <p className="mt-2 text-xs text-grey-ink">
                Demo only: these edits are held in browser state and are not saved to a database
                yet.
              </p>
              <button
                type="button"
                onClick={resetDemo}
                className="mt-7 inline-flex cursor-pointer items-center gap-2 rounded-md border border-grass bg-grass px-4.5 py-2.5 text-xs font-bold text-gallifrey transition-colors hover:bg-grass-mid"
              >
                Reset demo to edit again
              </button>
            </>
          )}
        </section>
      </main>
    );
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
              E-ducare / projects / infrastructure / revision
            </p>
            <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.1] font-bold tracking-[-0.045em]">
              Revise Project Request
            </h1>
          </div>
        </div>
        <span className="rounded-full border border-courgette bg-cucumber px-3 py-1.5 text-[10px] font-bold tracking-[0.08em] text-grass-dark uppercase">
          {headerPillText}
        </span>
      </header>

      <section className="mb-6 rounded-xl border border-grey-mid bg-gallifrey p-5.5 sm:p-6.5">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="mb-1.5 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
              {submission.reference} · Project revision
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
          <div className="grid justify-items-start gap-2 sm:justify-items-end">
            <span className="rounded-full border border-red-300 bg-red-50 px-3 py-1.5 text-[10px] font-bold tracking-[0.06em] text-red-700">
              Needs revision
            </span>
            <span className="rounded-lg bg-grey-light px-3.5 py-2 text-xs text-grey-ink">
              Review round {submission.currentRound} · Submitted {submission.submittedOn}
            </span>
          </div>
        </div>

        <div className="mt-5 border-t border-grey-mid pt-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-body">
              Sections to update ({updatedCount} of {requestedSections.length} updated)
            </p>
            <p className="text-[11px] text-grey-ink">
              Approved sections are locked and cannot be edited.
            </p>
          </div>
          <nav aria-label="Sections needing revision" className="flex flex-wrap gap-2">
            {requestedSections.map((section) => {
              const updated = sectionEdited[section.key];
              return (
                <a
                  key={section.key}
                  href={`#section-${section.key}`}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    updated
                      ? "border-grass/30 bg-cucumber text-grass-dark hover:bg-semi-courgette"
                      : "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                  }`}
                >
                  <span aria-hidden="true">{updated ? "✓" : "•"}</span>
                  {section.label}
                </a>
              );
            })}
          </nav>
        </div>
      </section>

      <form noValidate onSubmit={handleSubmit}>
        <section aria-label="Project narrative fields" className="mb-12">
          <div className="grid gap-4">
            {narrativeFields.map((field) => {
              const editable = needsRevision(field.key);
              const updated = editable && sectionEdited[field.key];

              return (
                <article
                  key={field.key}
                  id={`section-${field.key}`}
                  className="scroll-mt-6 rounded-xl border border-grey-mid bg-gallifrey p-4.5 sm:p-5"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={`revision-${field.key}`}
                      className="text-base font-semibold tracking-[-0.02em]"
                    >
                      {field.label}
                    </label>
                    <StatusBadge status={sectionBadgeStatus(editable, updated)} />
                  </div>
                  <ReviewerNote feedback={reviewerFeedback[field.key]} />
                  <p className="mb-1.5 text-[10px] font-semibold text-grey-ink">
                    {editable
                      ? updated
                        ? "Updated response"
                        : "Update your response"
                      : "Approved response (locked)"}
                  </p>
                  <textarea
                    id={`revision-${field.key}`}
                    name={field.key}
                    rows={field.rows}
                    value={narrative[field.key]}
                    readOnly={!editable}
                    required={editable}
                    onChange={(event) =>
                      setNarrative((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }))
                    }
                    className={`${controlClass(editable, updated)} resize-y`}
                  />
                </article>
              );
            })}
          </div>
        </section>

        <section
          id="section-beneficiaries"
          aria-labelledby="beneficiaries-title"
          className="mb-12 scroll-mt-6"
        >
          <SectionHeading
            id="beneficiaries-title"
            number="01"
            title="Beneficiaries"
            note="People or households this project will support."
            status={sectionBadgeStatus(needsRevision("beneficiaries"), sectionEdited.beneficiaries)}
          />
          <ReviewerNote feedback={reviewerFeedback.beneficiaries} />
          <div className="overflow-x-auto rounded-xl border border-grey-mid bg-gallifrey">
            <table className="w-full min-w-190 border-collapse text-left">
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
                  {needsRevision("beneficiaries") && (
                    <th scope="col" className="px-3.5 py-3">
                      Row
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {beneficiaries.map((person) => {
                  const editable = needsRevision("beneficiaries");
                  const updated = editable && sectionEdited.beneficiaries;
                  const cellClass = controlClass(editable, updated);
                  const fullName = `${person.firstname} ${person.surname}`.trim();

                  return (
                    <tr key={person.id} className="border-t border-grey-mid">
                      <td className="p-2">
                        <input
                          aria-label={`Beneficiary first name, ${fullName || "new row"}`}
                          value={person.firstname}
                          readOnly={!editable}
                          required={editable}
                          onChange={(event) =>
                            updateBeneficiary(person.id, {
                              firstname: event.target.value,
                            })
                          }
                          className={cellClass}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Beneficiary surname, ${fullName || "new row"}`}
                          value={person.surname}
                          readOnly={!editable}
                          required={editable}
                          onChange={(event) =>
                            updateBeneficiary(person.id, {
                              surname: event.target.value,
                            })
                          }
                          className={cellClass}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Additional information for ${fullName || "new row"}`}
                          value={person.info}
                          readOnly={!editable}
                          onChange={(event) =>
                            updateBeneficiary(person.id, {
                              info: event.target.value,
                            })
                          }
                          className={cellClass}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Family members for ${fullName || "new row"}`}
                          type="number"
                          min="1"
                          value={person.familyMembers}
                          readOnly={!editable}
                          required={editable}
                          onChange={(event) =>
                            updateBeneficiary(person.id, {
                              familyMembers: event.target.value,
                            })
                          }
                          className={cellClass}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Age for ${fullName || "new row"}`}
                          type="number"
                          min="0"
                          max="117"
                          value={person.age}
                          readOnly={!editable}
                          required={editable}
                          onChange={(event) =>
                            updateBeneficiary(person.id, {
                              age: event.target.value,
                            })
                          }
                          className={cellClass}
                        />
                      </td>
                      {editable && (
                        <td className="p-2">
                          <button
                            type="button"
                            disabled={beneficiaries.length === 1}
                            onClick={() =>
                              removeRow(beneficiaries, person.id, (next) => setBeneficiaries(next))
                            }
                            className="cursor-pointer rounded-md px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                            aria-label={`Remove ${fullName || "row"}`}
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {needsRevision("beneficiaries") && (
            <button
              type="button"
              onClick={() =>
                setBeneficiaries((current) => [
                  ...current,
                  {
                    id: crypto.randomUUID(),
                    firstname: "",
                    surname: "",
                    info: "",
                    familyMembers: "",
                    age: "",
                  },
                ])
              }
              className="mt-3 cursor-pointer rounded-md border border-grey-mid bg-gallifrey px-3 py-2 text-xs font-semibold text-body hover:border-grass hover:bg-cucumber"
            >
              + Add beneficiary
            </button>
          )}
        </section>

        <section id="section-costs" aria-labelledby="costs-title" className="mb-12 scroll-mt-6">
          <SectionHeading
            id="costs-title"
            number="02"
            title="Summary of projected costs"
            note="Show how the requested funds would be used."
            status={sectionBadgeStatus(needsRevision("costs"), sectionEdited.costs)}
          />
          <ReviewerNote feedback={reviewerFeedback.costs} />
          <p className={`mb-3.5 text-xs leading-relaxed ${muted}`}>
            NRC — non-recurring cost · RC — recurring cost
          </p>
          <div className="overflow-x-auto rounded-xl border border-grey-mid bg-gallifrey">
            <table className="w-full min-w-170 border-collapse text-left">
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
                  {needsRevision("costs") && (
                    <th scope="col" className="px-3.5 py-3">
                      Row
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {costs.map((cost) => {
                  const editable = needsRevision("costs");
                  const updated = editable && sectionEdited.costs;
                  const cellClass = controlClass(editable, updated);

                  return (
                    <tr key={cost.id} className="border-t border-grey-mid">
                      <td className="p-2">
                        <input
                          aria-label={`Cost item description, ${cost.description || "new row"}`}
                          value={cost.description}
                          readOnly={!editable}
                          required={editable}
                          onChange={(event) =>
                            updateCost(cost.id, {
                              description: event.target.value,
                            })
                          }
                          className={cellClass}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`Cost amount for ${cost.description || "new row"}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={cost.amount}
                          readOnly={!editable}
                          required={editable}
                          onChange={(event) => updateCost(cost.id, { amount: event.target.value })}
                          className={cellClass}
                        />
                      </td>
                      <td className="p-2">
                        <select
                          aria-label={`Cost category for ${cost.description || "new row"}`}
                          value={cost.category}
                          disabled={!editable}
                          onChange={(event) =>
                            updateCost(cost.id, {
                              category: event.target.value as ProjectCost["category"],
                            })
                          }
                          className={`${cellClass} disabled:cursor-default disabled:opacity-100`}
                        >
                          <option value="NRC">NRC</option>
                          <option value="RC">RC</option>
                        </select>
                      </td>
                      {editable && (
                        <td className="p-2">
                          <button
                            type="button"
                            disabled={costs.length === 1}
                            onClick={() => removeRow(costs, cost.id, (next) => setCosts(next))}
                            className="cursor-pointer rounded-md px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                            aria-label={`Remove ${cost.description || "row"}`}
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {needsRevision("costs") && (
            <button
              type="button"
              onClick={() =>
                setCosts((current) => [
                  ...current,
                  {
                    id: crypto.randomUUID(),
                    description: "",
                    amount: "",
                    category: "NRC",
                  },
                ])
              }
              className="mt-3 cursor-pointer rounded-md border border-grey-mid bg-gallifrey px-3 py-2 text-xs font-semibold text-body hover:border-grass hover:bg-cucumber"
            >
              + Add cost item
            </button>
          )}
        </section>

        <section
          id="section-fundsNeededBy"
          aria-label="Funds needed by"
          className="mb-8 scroll-mt-6"
        >
          <article className="rounded-xl border border-grey-mid bg-gallifrey p-4.5">
            <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
              <StatusBadge
                status={sectionBadgeStatus(
                  needsRevision("fundsNeededBy"),
                  sectionEdited.fundsNeededBy,
                )}
              />
            </div>
            <ReviewerNote feedback={reviewerFeedback.fundsNeededBy} />
            <DateField
              name="revision-funds-needed"
              label="Funds needed by"
              value={fundsNeededBy}
              required={needsRevision("fundsNeededBy")}
              disabled={!needsRevision("fundsNeededBy")}
              error={dateError}
              className="mt-0 w-full"
              onChange={(value) => {
                setFundsNeededBy(value);
                setDateError("");
              }}
            />
          </article>
        </section>

        <section
          id="section-additionalInfo"
          aria-label="Additional information"
          className="mb-12 scroll-mt-6"
        >
          <article className="rounded-xl border border-grey-mid bg-gallifrey p-4.5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="revision-additional-info" className="text-sm font-semibold">
                Additional information
              </label>
              <StatusBadge
                status={sectionBadgeStatus(
                  needsRevision("additionalInfo"),
                  sectionEdited.additionalInfo,
                )}
              />
            </div>
            <ReviewerNote feedback={reviewerFeedback.additionalInfo} />
            <textarea
              id="revision-additional-info"
              rows={4}
              value={additionalInfo}
              readOnly={!needsRevision("additionalInfo")}
              onChange={(event) => setAdditionalInfo(event.target.value)}
              className={`${controlClass(needsRevision("additionalInfo"), sectionEdited.additionalInfo)} resize-y`}
            />
          </article>
        </section>

        <footer className="border-t border-grey-mid pt-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className={`max-w-130 text-xs leading-relaxed ${muted}`}>
              {allRequestedEdited
                ? "All requested sections have been updated. You can resubmit for review."
                : `Update all ${requestedSections.length} requested sections (${requestedSections.length - updatedCount} remaining) before resubmitting.`}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {isConnected && (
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
                type="submit"
                disabled={!allRequestedEdited || saving || submitting}
                className={`inline-flex min-w-52 items-center justify-between gap-8 rounded-md border px-4.5 py-3 text-xs font-bold transition-colors ${
                  allRequestedEdited && !saving && !submitting
                    ? "cursor-pointer border-grass bg-grass text-gallifrey hover:bg-grass-mid"
                    : "cursor-not-allowed border-grey-mid bg-grey-mid text-body"
                }`}
              >
                <span>{submitting ? "Submitting..." : "Resubmit for review"}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
          {error && (
            <p className="mt-3 text-right text-xs text-red-600" role="alert">
              {error}
            </p>
          )}
        </footer>
      </form>
    </main>
  );
}
