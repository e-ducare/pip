"use client";

import { cn } from "cn";
import { useMemo, useState } from "react";
import {
  SPONSORSHIP_COST_KEYS,
  isAllowedCurrencyInput,
  type NarrativeFieldKey,
  type ProjectCurrency,
  type SponsorshipCostKey,
} from "@/lib/project-validation";
import type { SponsorshipStudentRecord } from "@/lib/projects";
import { CURRENCY_META, CurrencySelect } from "../_components/currency-select";
import { DateField } from "../_components/date-field";
import { FormActionBar, ProgressSavedBanner } from "../_components/form-action-bar";
import { SubmittedConfirmation } from "../_components/submitted-confirmation";

export type SponsorshipStudentRow = {
  id: string;
  firstname: string;
  surname: string;
  schoolName: string;
  age: string;
  grade: string;
  nextGradeDate: string;
  siblingsTotal: string;
  siblingsAtCanaan: string;
  isBoarding: boolean;
} & Record<SponsorshipCostKey, string>;

export type SponsorshipInitialData = {
  projectId: string;
  programId: string;
  programName: string;
  title: string;
  location: string;
  currency: ProjectCurrency;
  projectDurationMonths: number | null;
  situation?: string;
  risk?: string;
  goal?: string;
  mission?: string;
  change?: string;
  sustainability?: string;
  students: SponsorshipStudentRecord[];
};

const NARRATIVE_TEXT_FIELDS: Array<{
  name: NarrativeFieldKey;
  label: string;
  rows: number;
  placeholder: string;
}> = [
  {
    name: "situation",
    label: "The situation",
    rows: 2,
    placeholder: "Explain the situation requiring funds. Few lines is enough",
  },
  {
    name: "risk",
    label: "The risk",
    rows: 2,
    placeholder:
      "Explain the risk if we don't do this project. Gravity of the situation, major problem faced that needs to be addressed. Few lines is enough",
  },
  {
    name: "goal",
    label: "The goal",
    rows: 2,
    placeholder:
      "Explain what we aim to achieve with this project. This will clarify what we are trying to change and why. Few lines is enough",
  },
  {
    name: "mission",
    label: "E-ducare's mission adherence",
    rows: 4,
    placeholder:
      "Explain how this project is aligned with e-ducare's mission (vulnerable children's education). Consider that educare wants to provide a holistic approach, therefore children well-being (such as, providing clean water access, health, proper meals, clothing, etc.) is part of our mission",
  },
  {
    name: "change",
    label: "What are we changing",
    rows: 2,
    placeholder: "Explain what impact will create this project. Few lines is enough",
  },
  {
    name: "sustainability",
    label: "Sustainability / compliance",
    rows: 4,
    placeholder:
      "Explain how this project will be sustainable in the medium/long term. And how do we guarantee compliance with e-ducare mission, national policies and rules. Few lines is enough.",
  },
];

const COST_COLUMNS: Array<{
  key: SponsorshipCostKey;
  label: string;
  width: string;
}> = [
  { key: "costSchoolFee", label: "School Fee", width: "min-w-32" },
  { key: "costUniformClothes", label: "Uniform / Clothes", width: "min-w-32" },
  { key: "costGirlsNeeds", label: "Girls' Needs", width: "min-w-28" },
  { key: "costHealthInsurance", label: "Health Insurance", width: "min-w-32" },
  { key: "costStationaryBooks", label: "Stationary / Books", width: "min-w-32" },
  { key: "costTransportation", label: "Transportation", width: "min-w-30" },
  { key: "costPocketMoney", label: "Pocket Money", width: "min-w-28" },
  { key: "costNationalExams", label: "National Exams", width: "min-w-30" },
  { key: "costFood", label: "Food Costs", width: "min-w-28" },
  { key: "costCare", label: "Care Costs", width: "min-w-28" },
  { key: "costOther", label: "Other", width: "min-w-28" },
];

const newStudentRow = (): SponsorshipStudentRow => ({
  id: crypto.randomUUID(),
  firstname: "",
  surname: "",
  schoolName: "",
  age: "",
  grade: "",
  nextGradeDate: "",
  siblingsTotal: "",
  siblingsAtCanaan: "",
  isBoarding: false,
  costSchoolFee: "",
  costUniformClothes: "",
  costGirlsNeeds: "",
  costHealthInsurance: "",
  costStationaryBooks: "",
  costTransportation: "",
  costPocketMoney: "",
  costNationalExams: "",
  costFood: "",
  costCare: "",
  costOther: "",
});

function fromRecord(record: SponsorshipStudentRecord): SponsorshipStudentRow {
  const cleanCost = (raw: string) => {
    const n = Number(raw);
    return !raw || !Number.isFinite(n) || n === 0 ? "" : raw;
  };
  return {
    id: record.id || crypto.randomUUID(),
    firstname: record.firstname,
    surname: record.surname,
    schoolName: record.schoolName,
    age: record.age,
    grade: record.grade,
    nextGradeDate: record.nextGradeDate,
    siblingsTotal: record.siblingsTotal,
    siblingsAtCanaan: record.siblingsAtCanaan,
    isBoarding: record.isBoarding,
    costSchoolFee: cleanCost(record.costSchoolFee),
    costUniformClothes: cleanCost(record.costUniformClothes),
    costGirlsNeeds: cleanCost(record.costGirlsNeeds),
    costHealthInsurance: cleanCost(record.costHealthInsurance),
    costStationaryBooks: cleanCost(record.costStationaryBooks),
    costTransportation: cleanCost(record.costTransportation),
    costPocketMoney: cleanCost(record.costPocketMoney),
    costNationalExams: cleanCost(record.costNationalExams),
    costFood: cleanCost(record.costFood),
    costCare: cleanCost(record.costCare),
    costOther: cleanCost(record.costOther),
  };
}

function rowTotalLocal(row: SponsorshipStudentRow): number {
  return SPONSORSHIP_COST_KEYS.reduce((sum, key) => {
    const value = Number(row[key]);
    return sum + (Number.isFinite(value) && value >= 0 ? value : 0);
  }, 0);
}

function formatMoney(amount: number, currency: ProjectCurrency): string {
  const decimals = CURRENCY_META[currency].decimals;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
}

const cellInput =
  "min-h-13.75 w-full bg-gallifrey px-3 py-2 text-sm text-body outline-none transition-colors placeholder:text-grey-ink/70 focus:bg-grey-light";
const tdCell = "border-r border-b border-grey-mid p-0 align-middle";
const thBase =
  "border-r border-b border-grey-mid px-3 py-2.5 text-left text-[10px] leading-[1.3] font-semibold tracking-[0.07em] text-grey-ink uppercase bg-grey-light/70";

export function SponsorshipForm({
  programId,
  programName,
  initialData,
}: {
  programId: string;
  programName: string;
  initialData?: SponsorshipInitialData;
}) {
  const [projectId, setProjectId] = useState<string | null>(initialData?.projectId ?? null);
  const [title, setTitle] = useState(initialData?.title ?? "");
  const [location, setLocation] = useState(initialData?.location ?? "");
  const [currency, setCurrency] = useState<ProjectCurrency>(initialData?.currency ?? "USD");
  const [projectDurationMonths, setProjectDurationMonths] = useState(
    initialData?.projectDurationMonths ? String(initialData.projectDurationMonths) : "12",
  );
  const [narrative, setNarrative] = useState<Record<NarrativeFieldKey, string>>(() => ({
    situation: initialData?.situation ?? "",
    risk: initialData?.risk ?? "",
    goal: initialData?.goal ?? "",
    mission: initialData?.mission ?? "",
    change: initialData?.change ?? "",
    sustainability: initialData?.sustainability ?? "",
  }));
  const [students, setStudents] = useState<SponsorshipStudentRow[]>(() =>
    initialData && initialData.students.length > 0
      ? initialData.students.map(fromRecord)
      : [newStudentRow(), newStudentRow(), newStudentRow()],
  );
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<{
    projectId: string;
    studentCount: number;
  } | null>(null);
  const [error, setError] = useState("");

  const currencyMeta = CURRENCY_META[currency];

  const columnTotals = useMemo(() => {
    const sums = {} as Record<SponsorshipCostKey, number>;
    for (const key of SPONSORSHIP_COST_KEYS) sums[key] = 0;
    let grand = 0;
    for (const row of students) {
      for (const key of SPONSORSHIP_COST_KEYS) {
        const val = Number(row[key]);
        if (Number.isFinite(val) && val >= 0) {
          sums[key] += val;
          grand += val;
        }
      }
    }
    return { sums, grand };
  }, [students]);

  function updateStudent(id: string, patch: Partial<SponsorshipStudentRow>) {
    setStudents((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function duplicateStudent(id: string) {
    setStudents((rows) => {
      const index = rows.findIndex((row) => row.id === id);
      if (index === -1) return rows;
      const source = rows[index];
      const copy: SponsorshipStudentRow = {
        ...source,
        id: crypto.randomUUID(),
        // Clear person-specific identity & sibling counts; preserve school/grade/boarding/costs.
        firstname: "",
        surname: "",
        age: "",
        siblingsTotal: "",
        siblingsAtCanaan: "",
      };
      return [...rows.slice(0, index + 1), copy, ...rows.slice(index + 1)];
    });
  }

  function removeStudent(id: string) {
    setStudents((rows) => (rows.length > 1 ? rows.filter((row) => row.id !== id) : rows));
  }

  function buildPayload(action: "save_and_exit" | "submit") {
    return {
      action,
      projectId: projectId ?? undefined,
      programId,
      projectType: "sponsorship" as const,
      title: title.trim(),
      location: location.trim(),
      currency,
      projectDurationMonths: projectDurationMonths.trim(),
      situation: narrative.situation.trim(),
      risk: narrative.risk.trim(),
      goal: narrative.goal.trim(),
      mission: narrative.mission.trim(),
      change: narrative.change.trim(),
      sustainability: narrative.sustainability.trim(),
      students: students.map(({ id: _id, ...rest }) => rest),
    };
  }

  async function sendRequest(action: "save_and_exit" | "submit") {
    setError("");
    if (!title.trim()) {
      setError("Project Name must be filled before Saving the form");
      document.getElementById("sponsorship-title")?.focus();
      return;
    }

    if (action === "save_and_exit") {
      setSaving(true);
    } else {
      setSubmitting(true);
    }

    try {
      const response = await fetch("/api/sponsorship", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(action)),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        projectId?: string;
        error?: string;
      } | null;

      if (!response.ok || !result?.ok) {
        setError(result?.error || "Could not save your sponsorship form. Please try again.");
        return;
      }

      if (result.projectId) {
        setProjectId(result.projectId);
      }

      if (action === "save_and_exit") {
        setSavedBanner(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        setSubmittedInfo({
          projectId: result.projectId ?? projectId ?? "",
          studentCount: students.filter(
            (row) => row.firstname.trim() || row.surname.trim() || rowTotalLocal(row) > 0,
          ).length,
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch {
      setError("Could not save your sponsorship form. Please try again.");
    } finally {
      setSaving(false);
      setSubmitting(false);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendRequest("submit");
  }

  if (savedBanner) {
    return <ProgressSavedBanner />;
  }

  if (submittedInfo) {
    return (
      <SubmittedConfirmation
        description={`Your sponsorship request (${title.trim()} · ${submittedInfo.studentCount} ${submittedInfo.studentCount === 1 ? "student" : "students"}) has been recorded and is ready for review.`}
        projectId={submittedInfo.projectId}
      />
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit}>
      <section className="mb-10 max-w-165">
        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          <p className="text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            Sponsorship request · {programName}
          </p>
          {projectId && (
            <span className="inline-flex items-center rounded-full border border-courgette bg-cucumber px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-grass-dark uppercase">
              In Progress
            </span>
          )}
        </div>
        <h2 className="text-[clamp(34px,5vw,54px)] leading-[1.08] font-bold tracking-[-0.045em]">
          Sponsored students &amp; costs.
        </h2>
        <p className="mt-3.5 max-w-135 text-sm leading-[1.6] text-grey-ink">
          Enter each student&apos;s details and projected costs in your selected currency. Empty
          cost fields default to 0 on submission.
        </p>
      </section>

      <div className="grid gap-6 rounded-xl border border-grey-mid bg-gallifrey p-6 sm:grid-cols-2 lg:grid-cols-4">
        <section className="sm:col-span-2">
          <label
            htmlFor="sponsorship-title"
            className="mb-2 block text-sm font-semibold tracking-tight text-body"
          >
            Project Name <span className="text-grass">*</span>
          </label>
          <input
            id="sponsorship-title"
            type="text"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError("");
            }}
            placeholder="e.g. Sponsorship Request 2026"
            className="block min-h-11 w-full rounded-lg border border-grey-mid bg-gallifrey px-3.5 py-2 text-sm text-body outline-none transition-colors focus:border-grass focus:bg-grey-light"
          />
        </section>

        <section>
          <label
            htmlFor="sponsorship-location"
            className="mb-2 block text-sm font-semibold tracking-tight text-body"
          >
            Location
          </label>
          <input
            id="sponsorship-location"
            type="text"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="e.g. Region, Country"
            className="block min-h-11 w-full rounded-lg border border-grey-mid bg-gallifrey px-3.5 py-2 text-sm text-body outline-none transition-colors focus:border-grass focus:bg-grey-light"
          />
        </section>

        <section>
          <label
            htmlFor="sponsorship-duration"
            className="mb-2 block text-sm font-semibold tracking-tight text-body"
          >
            Project Duration (months) <span className="text-grass">*</span>
          </label>
          <input
            id="sponsorship-duration"
            type="number"
            min="1"
            step="1"
            value={projectDurationMonths}
            onChange={(event) => setProjectDurationMonths(event.target.value)}
            placeholder="12"
            className="block min-h-11 w-full rounded-lg border border-grey-mid bg-gallifrey px-3.5 py-2 text-sm text-body outline-none transition-colors focus:border-grass focus:bg-grey-light"
          />
        </section>

        <div className="sm:col-span-2 lg:col-span-4 border-t border-grey-mid pt-4 flex flex-wrap items-center justify-between gap-4">
          <CurrencySelect
            id="sponsorship-currency"
            value={currency}
            onChange={setCurrency}
            required
          />
          <p className="text-xs text-grey-ink">
            Totals in USD/EUR and monthly equivalents are calculated automatically on save and
            submission.
          </p>
        </div>
      </div>

      <div className="space-y-10.5 mt-10.5 max-sm:mt-8.5 max-sm:space-y-8.5">
        {NARRATIVE_TEXT_FIELDS.map((field) => (
          <section key={field.name} className="w-full">
            <label
              className="mb-3.25 block text-lg font-semibold tracking-tight text-body"
              htmlFor={`sponsorship-${field.name}`}
            >
              {field.label}{" "}
              <span className="text-grass" aria-hidden="true">
                *
              </span>
            </label>
            <textarea
              id={`sponsorship-${field.name}`}
              name={field.name}
              rows={field.rows}
              placeholder={field.placeholder}
              required
              value={narrative[field.name]}
              onChange={(event) => {
                const value = event.target.value;
                setNarrative((current) => ({ ...current, [field.name]: value }));
                if (error) setError("");
              }}
              className="block min-h-22 w-full resize-y rounded-lg border border-grey-mid bg-gallifrey px-4.5 py-4.25 text-sm leading-normal text-body outline-none transition-colors duration-180 placeholder:text-grey-ink focus:border-grass focus:bg-grey-light"
            />
          </section>
        ))}
      </div>

      <section className="mt-16 max-sm:mt-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <span className="text-[11px] font-bold tracking-widest text-grass">01</span>
            <h3 className="text-[24px] leading-[1.1] font-bold tracking-[-0.04em]">
              Sponsored Students ({students.length})
            </h3>
          </div>
          <p className="text-xs text-grey-ink">
            Scroll horizontally inside the table for details and cost columns →
          </p>
        </div>

        <div className="overflow-x-auto rounded-lg border border-grey-mid bg-gallifrey">
          <table className="w-max min-w-full border-separate border-spacing-0">
            <thead>
              {/* Column header row */}
              <tr>
                <th className={cn(thBase, "w-10 min-w-10 bg-grey-light text-center")}>#</th>
                <th className={cn(thBase, "w-36 min-w-36 bg-grey-light")}>
                  First Name <span className="text-grass">*</span>
                </th>
                <th className={cn(thBase, "w-36 min-w-36 bg-grey-light")}>
                  Surname <span className="text-grass">*</span>
                </th>
                <th className={cn(thBase, "min-w-44")}>
                  Name of School <span className="text-grass">*</span>
                </th>
                <th className={cn(thBase, "min-w-20")}>
                  Age <span className="text-grass">*</span>
                </th>
                <th className={cn(thBase, "min-w-28")}>
                  Grade <span className="text-grass">*</span>
                </th>
                <th className={cn(thBase, "min-w-36")}>
                  Going to next grade <span className="text-grass">*</span>
                </th>
                <th className={cn(thBase, "min-w-24")}>
                  Siblings Total <span className="text-grass">*</span>
                </th>
                <th className={cn(thBase, "min-w-24")}>
                  Siblings at Canaan <span className="text-grass">*</span>
                </th>
                <th className={cn(thBase, "min-w-28 text-center")}>Boarding</th>
                {COST_COLUMNS.map((col) => (
                  <th key={col.key} className={cn(thBase, col.width)}>
                    {col.label}
                  </th>
                ))}
                <th className={cn(thBase, "w-34 min-w-34 border-l bg-grey-light text-right")}>
                  Total ({currency})
                </th>
                <th
                  className={cn(
                    thBase,
                    "sticky right-0 z-20 w-22 min-w-22 border-r-0 border-l bg-grey-light text-center shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.08)]",
                  )}
                >
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {students.map((student, index) => {
                const total = rowTotalLocal(student);
                return (
                  <tr key={student.id} className="group">
                    <td
                      className={cn(
                        tdCell,
                        "w-10 min-w-10 bg-gallifrey text-center text-xs font-semibold text-grey-ink group-hover:bg-grey-light/60",
                      )}
                    >
                      {index + 1}
                    </td>
                    <td className={cn(tdCell, "w-36 min-w-36 bg-gallifrey")}>
                      <input
                        aria-label={`Row ${index + 1} first name`}
                        className={cellInput}
                        placeholder="First name"
                        value={student.firstname}
                        onChange={(event) =>
                          updateStudent(student.id, { firstname: event.target.value })
                        }
                      />
                    </td>
                    <td className={cn(tdCell, "w-36 min-w-36 bg-gallifrey")}>
                      <input
                        aria-label={`Row ${index + 1} surname`}
                        className={cellInput}
                        placeholder="Surname"
                        value={student.surname}
                        onChange={(event) =>
                          updateStudent(student.id, { surname: event.target.value })
                        }
                      />
                    </td>

                    <td className={tdCell}>
                      <input
                        aria-label={`Row ${index + 1} school name`}
                        className={cellInput}
                        placeholder="School name"
                        value={student.schoolName}
                        onChange={(event) =>
                          updateStudent(student.id, { schoolName: event.target.value })
                        }
                      />
                    </td>
                    <td className={tdCell}>
                      <input
                        aria-label={`Row ${index + 1} age`}
                        className={cn(cellInput, "tabular-nums")}
                        type="number"
                        min="1"
                        max="115"
                        step="1"
                        placeholder="Age"
                        value={student.age}
                        onChange={(event) => updateStudent(student.id, { age: event.target.value })}
                      />
                    </td>
                    <td className={tdCell}>
                      <input
                        aria-label={`Row ${index + 1} grade`}
                        className={cn(cellInput, "tabular-nums")}
                        type="number"
                        min="0"
                        step="1"
                        placeholder="e.g. 5"
                        value={student.grade}
                        onChange={(event) =>
                          updateStudent(student.id, { grade: event.target.value })
                        }
                      />
                    </td>
                    <td className={tdCell}>
                      <DateField
                        compact
                        name={`next-grade-${student.id}`}
                        label={`Row ${index + 1} going to next grade`}
                        value={student.nextGradeDate}
                        onChange={(value) => updateStudent(student.id, { nextGradeDate: value })}
                      />
                    </td>
                    <td className={tdCell}>
                      <input
                        aria-label={`Row ${index + 1} siblings in total`}
                        className={cn(cellInput, "tabular-nums")}
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={student.siblingsTotal}
                        onChange={(event) =>
                          updateStudent(student.id, { siblingsTotal: event.target.value })
                        }
                      />
                    </td>
                    <td className={tdCell}>
                      <input
                        aria-label={`Row ${index + 1} siblings at Canaan`}
                        className={cn(cellInput, "tabular-nums")}
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={student.siblingsAtCanaan}
                        onChange={(event) =>
                          updateStudent(student.id, { siblingsAtCanaan: event.target.value })
                        }
                      />
                    </td>

                    {/* Boarding toggle */}
                    <td className={cn(tdCell, "px-2 text-center")}>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={student.isBoarding}
                        aria-label={`Row ${index + 1} boarding`}
                        onClick={() =>
                          updateStudent(student.id, { isBoarding: !student.isBoarding })
                        }
                        className={cn(
                          "inline-flex h-8 w-20 cursor-pointer items-center justify-center rounded-full border text-xs font-semibold transition-colors",
                          student.isBoarding
                            ? "border-grass bg-cucumber text-grass-dark"
                            : "border-grey-mid bg-grey-light text-grey-ink hover:border-grass/60",
                        )}
                      >
                        {student.isBoarding ? "Yes" : "No"}
                      </button>
                    </td>

                    {COST_COLUMNS.map((col) => (
                      <td key={col.key} className={tdCell}>
                        <input
                          aria-label={`Row ${index + 1} ${col.label}`}
                          className={cn(cellInput, "text-right tabular-nums")}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step={currencyMeta.step}
                          placeholder={currencyMeta.placeholder}
                          value={student[col.key]}
                          onChange={(event) => {
                            const next = event.target.value;
                            if (!isAllowedCurrencyInput(next)) return;
                            updateStudent(student.id, { [col.key]: next });
                          }}
                        />
                      </td>
                    ))}

                    <td
                      className={cn(
                        tdCell,
                        "w-34 min-w-34 border-l bg-grey-light/50 px-3 text-right text-sm font-bold text-body tabular-nums",
                      )}
                    >
                      {formatMoney(total, currency)}
                    </td>
                    <td
                      className={cn(
                        tdCell,
                        "sticky right-0 z-10 w-22 min-w-22 border-r-0 border-l bg-gallifrey px-1 shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.08)]",
                      )}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          title="Duplicate row (copies school, grade, boarding & costs)"
                          aria-label={`Duplicate row ${index + 1}`}
                          onClick={() => duplicateStudent(student.id)}
                          className="grid size-8 cursor-pointer place-items-center rounded text-xs font-semibold text-grass hover:bg-cucumber"
                        >
                          ⧉
                        </button>
                        <button
                          type="button"
                          title="Remove row"
                          aria-label={`Remove row ${index + 1}`}
                          disabled={students.length <= 1}
                          onClick={() => removeStudent(student.id)}
                          className="grid size-8 cursor-pointer place-items-center rounded text-lg text-red-500 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          ×
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="bg-cucumber/60 font-semibold">
                <td
                  colSpan={3}
                  className="sticky left-0 z-10 border-r border-grey-mid bg-cucumber px-3 py-3 text-xs font-bold tracking-wide text-grass-dark uppercase shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]"
                >
                  Totals ({students.length} rows)
                </td>
                <td
                  colSpan={7}
                  className="border-r border-grey-mid px-3 py-3 text-xs text-grey-ink"
                >
                  Column sums ({currency})
                </td>
                {COST_COLUMNS.map((col) => (
                  <td
                    key={col.key}
                    className="border-r border-grey-mid px-3 py-3 text-right text-xs font-semibold text-body tabular-nums"
                  >
                    {formatMoney(columnTotals.sums[col.key], currency)}
                  </td>
                ))}
                <td className="border-r border-l border-grey-mid bg-cucumber px-3 py-3 text-right text-sm font-bold text-grass-dark tabular-nums">
                  {formatMoney(columnTotals.grand, currency)}
                </td>
                <td className="sticky right-0 z-10 border-l border-grey-mid bg-cucumber px-2 py-3 text-center text-[10px] font-bold text-grass-dark uppercase shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                  {currency}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setStudents((rows) => [...rows, newStudentRow()])}
            className="cursor-pointer text-xs font-semibold text-grass hover:underline"
          >
            ＋ Add student
          </button>
          <p className="text-[11px] text-grey-ink">
            Tip: Use <span className="font-semibold text-grass">⧉</span> to duplicate a row&apos;s
            school, grade, boarding &amp; costs for classmates.
          </p>
        </div>
      </section>

      <FormActionBar
        submitLabel="Submit request"
        saving={saving}
        submitting={submitting}
        onSaveAndExit={() => void sendRequest("save_and_exit")}
        error={error}
        helperText={
          <>
            <span className="text-[18px] leading-none text-grass">*</span> Project Name is required
            to Save &amp; Exit or Submit
          </>
        }
      />
    </form>
  );
}
