"use client";

import { cn } from "cn";
import { useRef, useState } from "react";
import { isAllowedCurrencyInput, type ProjectCurrency } from "@/lib/project-validation";
import type { ProjectBeneficiaryRecord, ProjectCostRecord } from "@/lib/projects";
import { CURRENCY_META, CurrencySelect } from "../_components/currency-select";
import { DateField } from "../_components/date-field";
import { FormActionBar, ProgressSavedBanner } from "../_components/form-action-bar";
import { SubmittedConfirmation } from "../_components/submitted-confirmation";

export { DateField };

const kicker = "mb-1.75 text-[10px] font-bold tracking-[0.16em] text-grass uppercase";
const muted = "text-grey-ink";
const fieldControl =
  "w-full text-sm leading-normal text-body outline-none transition-colors duration-180 placeholder:text-grey-ink";
const cellControl = `${fieldControl} min-h-13.75 bg-gallifrey px-3.5 py-2.75 focus:bg-grey-light`;
const cell = "border-r border-b border-grey-mid last:border-r-0";
const formSection = "mt-10.5 max-sm:mt-8.5 w-full";
const tableSection = "mt-16 max-sm:mt-8.5";

const textFields = [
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

const fieldValuesByName = (data?: InfrastructureInitialData): Record<string, string> => ({
  situation: data?.situation ?? "",
  risk: data?.risk ?? "",
  goal: data?.goal ?? "",
  mission: data?.mission ?? "",
  change: data?.change ?? "",
  sustainability: data?.sustainability ?? "",
  additionalInfo: data?.additionalInfo ?? "",
});

type Person = {
  id: string;
  firstname: string;
  surname: string;
  info: string;
  familyMembers: string;
  age: string;
};
type Cost = { id: string; description: string; amount: string; category: string };

const newPerson = (): Person => ({
  id: crypto.randomUUID(),
  firstname: "",
  surname: "",
  info: "",
  familyMembers: "",
  age: "",
});
const newCost = (): Cost => ({
  id: crypto.randomUUID(),
  description: "",
  amount: "",
  category: "NRC",
});
const threeOf = <T,>(create: () => T) => [create(), create(), create()];

function updateRow<T extends { id: string }>(rows: T[], id: string, patch: Partial<T>) {
  return rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
}

function removeRow<T extends { id: string }>(rows: T[], id: string) {
  return rows.length > 1 ? rows.filter((row) => row.id !== id) : rows;
}

function trimRows<T extends { id: string }>(rows: T[]) {
  return rows.map(({ id: _id, ...row }) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value).trim()])),
  );
}

export type Role = "applicant" | "reviewer";
type Review = "approved" | "rejected";

export type InfrastructureInitialData = {
  projectId: string;
  title: string;
  location: string;
  currency: ProjectCurrency;
  situation: string;
  risk: string;
  goal: string;
  mission: string;
  change: string;
  sustainability: string;
  fundsNeededBy: string;
  additionalInfo: string;
  beneficiaries: ProjectBeneficiaryRecord[];
  costs: ProjectCostRecord[];
};

export function InfrastructureForm({
  programId,
  role,
  isReviewing,
  initialData,
}: {
  programId: string;
  role?: Role;
  isReviewing: boolean;
  initialData?: InfrastructureInitialData;
}) {
  const [projectId, setProjectId] = useState<string | null>(initialData?.projectId ?? null);
  const [title, setTitle] = useState(initialData?.title ?? "");
  const [location, setLocation] = useState(initialData?.location ?? "");
  const [people, setPeople] = useState<Person[]>(() =>
    initialData && initialData.beneficiaries.length > 0
      ? initialData.beneficiaries.map((b) => ({
          id: b.id || crypto.randomUUID(),
          firstname: b.firstname,
          surname: b.surname,
          info: b.info,
          familyMembers: b.familyMembers,
          age: b.age,
        }))
      : threeOf(newPerson),
  );
  const [costs, setCosts] = useState<Cost[]>(() =>
    initialData && initialData.costs.length > 0
      ? initialData.costs.map((c) => ({
          id: c.id || crypto.randomUUID(),
          description: c.description,
          amount: c.amount,
          category: c.category,
        }))
      : threeOf(newCost),
  );
  const [currency, setCurrency] = useState<ProjectCurrency>(initialData?.currency ?? "USD");
  const [reviews, setReviews] = useState<Record<string, Review>>({});
  const [fundsNeededBy, setFundsNeededBy] = useState(initialData?.fundsNeededBy ?? "");
  const [dateError, setDateError] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [submittedProjectId, setSubmittedProjectId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  let mode = "newForm";

  if (role == "applicant" && isReviewing) {
    mode = "re-submitting";
  }
  if (role == "reviewer" && isReviewing) {
    mode = "feedback";
  }

  let submitBtnText = "Submit request";

  if (mode === "re-submitting") {
    submitBtnText = "Save review";
  }
  if (mode === "feedback") {
    submitBtnText = "Submit feedback";
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    if (role === "applicant" && !fundsNeededBy) {
      const message = "Select the date by which the funds are needed.";
      setDateError(message);
      setError(message);
      document.getElementById("fundsNeededBy")?.focus();
      return;
    }
    setDateError("");
    if (role === "reviewer" && textFields.some((field) => !reviews[field.name])) {
      setError("Approve or reject every field before submitting.");
      return;
    }

    setSubmitting(true);
    // Only the textareas have a name, so FormData holds just the text fields.
    // Disabled textareas are left out, so a reviewer sends only their feedback.
    const payload = {
      ...Object.fromEntries(new FormData(form)),
      action: "submit" as const,
      projectId: projectId ?? undefined,
      programId,
      projectType: "infrastructure" as const,
      title: title.trim(),
      location: location.trim(),
      currency,
      fundsNeededBy,
      people: trimRows(people),
      costs: trimRows(costs),
      ...(role === "reviewer" && { reviews }),
    };

    try {
      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        projectId?: string;
        error?: string;
      } | null;
      if (!response.ok || !result?.ok) {
        setError(result?.error || "We could not save your request. Please try again.");
        return;
      }
      setProjectId(result.projectId ?? projectId);
      setSubmittedProjectId(result.projectId ?? "");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("We could not save your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveAndExit() {
    setError("");
    setDateError("");
    if (!title.trim()) {
      setError("Project Name must be filled before Saving the form");
      document.getElementById("title")?.focus();
      return;
    }

    const form = formRef.current;
    const formEntries = form ? Object.fromEntries(new FormData(form)) : {};

    setSaving(true);
    try {
      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formEntries,
          action: "save_and_exit" as const,
          projectId: projectId ?? undefined,
          programId,
          projectType: "infrastructure" as const,
          title: title.trim(),
          location: location.trim(),
          currency,
          fundsNeededBy,
          people: trimRows(people),
          costs: trimRows(costs),
        }),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        projectId?: string;
        error?: string;
      } | null;
      if (!response.ok || !result?.ok) {
        setError(result?.error || "We could not save your progress. Please try again.");
        return;
      }
      if (result.projectId) setProjectId(result.projectId);
      setSavedBanner(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("We could not save your progress. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function startNewRequest() {
    setProjectId(null);
    setTitle("");
    setLocation("");
    setPeople(threeOf(newPerson));
    setCosts(threeOf(newCost));
    setCurrency("USD");
    setReviews({});
    setFundsNeededBy("");
    setDateError("");
    setError("");
    setSavedBanner(false);
    setSubmittedProjectId(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (savedBanner) {
    return <ProgressSavedBanner />;
  }

  if (submittedProjectId !== null) {
    return (
      <SubmittedConfirmation
        description="Thank you for sharing the details of your project. Your request has been recorded and is ready for review."
        projectId={submittedProjectId}
        secondaryAction={
          <button
            className="cursor-pointer border-b border-grey-mid pb-1 text-xs leading-[normal] font-semibold text-grey-ink hover:text-body"
            type="button"
            onClick={startNewRequest}
          >
            Submit another request
          </button>
        }
      />
    );
  }

  const initialTextValues = fieldValuesByName(initialData);

  return (
    <form ref={formRef} noValidate onSubmit={handleSubmit}>
      <section className="mb-17.5 max-w-155 max-sm:mb-13">
        <p className={kicker}>Tell us what is needed</p>
        <h2 className="max-w-145 text-[clamp(36px,6vw,62px)] leading-[1.08] font-bold tracking-[-0.045em]">
          Help us understand the project.
        </h2>
        <p className={`mt-4.5 max-w-110 text-base leading-[1.6] ${muted}`}>
          A clear, honest overview helps us direct support where it can have the greatest effect.
        </p>
      </section>

      <div className="grid gap-6 sm:grid-cols-2">
        <section className="w-full">
          <label className="mb-3.25 block text-lg font-semibold tracking-tight" htmlFor="title">
            Project name
            {role === "applicant" && (
              <>
                {" "}
                <span className="text-grass" aria-hidden="true">
                  *
                </span>
              </>
            )}
          </label>
          <input
            id="title"
            name="title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Safe Water for Primary School"
            required={role === "applicant"}
            disabled={role === "reviewer"}
            className={`${fieldControl} block min-h-13.75 rounded-lg border border-grey-mid bg-gallifrey px-4.5 py-3.5 focus:border-grass focus:bg-grey-light`}
          />
        </section>

        <section className="w-full">
          <label className="mb-3.25 block text-lg font-semibold tracking-tight" htmlFor="location">
            Location
            {role === "applicant" && (
              <>
                {" "}
                <span className="text-grass" aria-hidden="true">
                  *
                </span>
              </>
            )}
          </label>
          <input
            id="location"
            name="location"
            type="text"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="e.g. Lengiloriti, Tanzania"
            required={role === "applicant"}
            disabled={role === "reviewer"}
            className={`${fieldControl} block min-h-13.75 rounded-lg border border-grey-mid bg-gallifrey px-4.5 py-3.5 focus:border-grass focus:bg-grey-light`}
          />
        </section>
      </div>

      {textFields.map((field) => (
        <div key={field.name} className="flex flex-row items-end gap-4">
          <TextField
            {...field}
            defaultValue={initialTextValues[field.name]}
            required={role === "applicant"}
            disabled={role === "reviewer"}
          />
          {role === "reviewer" && (
            <>
              <div className="flex shrink-0 flex-col gap-2">
                <ReviewButton
                  active={reviews[field.name] === "approved"}
                  onClick={() =>
                    setReviews((current) => ({ ...current, [field.name]: "approved" }))
                  }
                >
                  ✓ Approve
                </ReviewButton>
                <ReviewButton
                  active={reviews[field.name] === "rejected"}
                  tone="reject"
                  onClick={() =>
                    setReviews((current) => ({ ...current, [field.name]: "rejected" }))
                  }
                >
                  × Reject
                </ReviewButton>
              </div>
              {reviews[field.name] === "rejected" && (
                <textarea
                  name={`${field.name}_reviewer`}
                  aria-label={`Review feedback for ${field.label}`}
                  placeholder="Explain what needs to change"
                  rows={field.rows}
                  required
                  className={cn(
                    fieldControl,
                    "block min-h-22 w-1/2 resize-y rounded-lg border border-red-300 bg-gallifrey px-4.5 py-4.25 focus:border-red-400 focus:bg-grey-light",
                  )}
                />
              )}
            </>
          )}
        </div>
      ))}

      <section className={tableSection}>
        <SectionHeading
          number="01"
          title="Beneficiaries"
          note="List the people or households this project will support."
        />
        <Table
          headers={[
            ["FirstName", "w-[17%]"],
            ["Surname", "w-[17%]"],
            ["Additional info", "w-[31%]"],
            [
              <>
                N. family
                <br />
                members
              </>,
              "w-[17%]",
            ],
            ["Age", "w-[12%]"],
            ["Delete row", "w-22"],
          ]}
        >
          {people.map((person) => {
            const update = (patch: Partial<Person>) =>
              setPeople((rows) => updateRow(rows, person.id, patch));
            return (
              <tr key={person.id}>
                <td className={cell}>
                  <input
                    className={cellControl}
                    placeholder="First name"
                    value={person.firstname}
                    onChange={(event) => update({ firstname: event.target.value })}
                  />
                </td>
                <td className={cell}>
                  <input
                    className={cellControl}
                    placeholder="Surname"
                    value={person.surname}
                    onChange={(event) => update({ surname: event.target.value })}
                  />
                </td>
                <td className={cell}>
                  <input
                    className={cellControl}
                    placeholder="Additional info"
                    value={person.info}
                    onChange={(event) => update({ info: event.target.value })}
                  />
                </td>
                <td className={cell}>
                  <input
                    className={cellControl}
                    type="number"
                    min="1"
                    placeholder="0"
                    value={person.familyMembers}
                    onChange={(event) => update({ familyMembers: event.target.value })}
                  />
                </td>
                <td className={cell}>
                  <input
                    className={cellControl}
                    type="number"
                    min="0"
                    max="117"
                    placeholder="Age"
                    value={person.age}
                    onChange={(event) => update({ age: event.target.value })}
                  />
                </td>
                <td className={cell}>
                  <RemoveButton
                    label="Remove person"
                    onClick={() => setPeople((rows) => removeRow(rows, person.id))}
                  />
                </td>
              </tr>
            );
          })}
        </Table>
        <AddButton onClick={() => setPeople((rows) => [...rows, newPerson()])}>
          ＋ Add person
        </AddButton>
      </section>

      <section className={tableSection}>
        <SectionHeading
          number="02"
          title="Summary of projected costs"
          note="Show how the requested funds would be used."
        />
        <p className={`mb-4 text-xs leading-[1.6] ${muted}`}>
          NRC - Non recurring costs is a fixed one-time payment that does not repeat
          <br />
          RC - recurring costs that repeat every set interval (eg: yearly)
        </p>
        <CurrencySelect value={currency} onChange={setCurrency} className="mb-4" />
        <Table
          headers={[
            ["Description of items required", "w-[29%]"],
            [
              <>
                Amount
                <br />
                {currency}
              </>,
              "w-[36%]",
            ],
            ["NRC / RC", "w-[17%]"],
            ["Delete row", "w-[12%]"],
          ]}
        >
          {costs.map((cost) => {
            const update = (patch: Partial<Cost>) =>
              setCosts((rows) => updateRow(rows, cost.id, patch));
            const currencyMeta = CURRENCY_META[currency];
            return (
              <tr key={cost.id}>
                <td className={cell}>
                  <input
                    className={cellControl}
                    placeholder="Item description"
                    value={cost.description}
                    onChange={(event) => update({ description: event.target.value })}
                  />
                </td>
                <td className={cell}>
                  <input
                    className={cellControl}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step={currencyMeta.step}
                    placeholder={currencyMeta.placeholder}
                    value={cost.amount}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (!isAllowedCurrencyInput(next)) return;
                      update({ amount: next });
                    }}
                  />
                </td>
                <td className={cell}>
                  <select
                    className={`${cellControl} cursor-pointer`}
                    aria-label="NRC or RC"
                    value={cost.category}
                    onChange={(event) => update({ category: event.target.value })}
                  >
                    <option value="">Select</option>
                    <option value="NRC">NRC</option>
                    <option value="RC">RC</option>
                  </select>
                </td>
                <td className={cell}>
                  <RemoveButton
                    label="Remove cost item"
                    onClick={() => setCosts((rows) => removeRow(rows, cost.id))}
                  />
                </td>
              </tr>
            );
          })}
        </Table>
        <AddButton onClick={() => setCosts((rows) => [...rows, newCost()])}>
          ＋ Add cost item
        </AddButton>
      </section>

      <DateField
        name="fundsNeededBy"
        label="Funds needed by"
        value={fundsNeededBy}
        onChange={(value) => {
          setFundsNeededBy(value);
          if (value) {
            setDateError("");
            setError("");
          }
        }}
        error={dateError}
        required={role === "applicant"}
        disabled={role === "reviewer"}
      />

      <TextField
        name="additionalInfo"
        label="Additional information"
        rows={2}
        defaultValue={initialTextValues.additionalInfo}
        placeholder="If any."
        disabled={role === "reviewer"}
      />

      <FormActionBar
        submitLabel={submitBtnText}
        saving={saving}
        submitting={submitting}
        showSaveAndExit={role === "applicant"}
        onSaveAndExit={() => void handleSaveAndExit()}
        error={error}
      />
    </form>
  );
}

function TextField({
  name,
  label,
  rows,
  placeholder,
  required = false,
  ...rest
}: {
  name: string;
  label: string;
  rows: number;
  placeholder: string;
  required?: boolean;
} & Omit<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  "name" | "id" | "rows" | "placeholder" | "required" | "className"
>) {
  return (
    <section className={formSection}>
      <label className="mb-3.25 block text-lg font-semibold tracking-tight" htmlFor={name}>
        {label}
        {required && (
          <>
            {" "}
            <span className="text-grass" aria-hidden="true">
              *
            </span>
          </>
        )}
      </label>
      <textarea
        {...rest}
        id={name}
        name={name}
        rows={rows}
        placeholder={placeholder}
        required={required}
        className={`${fieldControl} block min-h-22 resize-y rounded-lg border border-grey-mid bg-gallifrey px-4.5 py-4.25 focus:border-grass focus:bg-grey-light`}
      />
    </section>
  );
}

function SectionHeading({ number, title, note }: { number: string; title: string; note: string }) {
  return (
    <div className="mb-4.75 flex items-end justify-between gap-6 max-sm:block">
      <div className="flex items-baseline gap-3.25">
        <span className="text-[11px] font-bold tracking-widest text-grass">{number}</span>
        <h2 className="text-[25px] leading-[1.08] font-bold tracking-[-0.045em]">{title}</h2>
        <p className={`text-[11px] ${muted}`}>
          <span className="text-[20px] text-grass">*</span>
        </p>
      </div>
      <p
        className={`max-w-67.5 text-right text-xs leading-[1.6] max-sm:mt-2.75 max-sm:text-left ${muted}`}
      >
        {note}
      </p>
    </div>
  );
}

function Table({
  headers,
  children,
}: {
  headers: [React.ReactNode, string][];
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto border-y border-grey-mid">
      <table className="w-full min-w-155 table-fixed border-collapse">
        <thead>
          <tr>
            {headers.map(([header, width], index) => (
              <th
                key={index}
                className={`${cell} ${width} h-14 px-3.5 py-2.5 text-left text-[11px] leading-[1.25] font-medium tracking-[0.08em] uppercase ${muted}`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>td]:border-b-0">{children}</tbody>
      </table>
    </div>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      className={`grid min-h-13.75 w-full cursor-pointer place-items-center text-lg text-red-500 hover:text-red-700`}
      type="button"
      aria-label={label}
      onClick={onClick}
    >
      ×
    </button>
  );
}

function ReviewButton({
  active,
  tone = "approve",
  onClick,
  children,
}: {
  active: boolean;
  tone?: "approve" | "reject";
  onClick: () => void;
  children: React.ReactNode;
}) {
  const color =
    tone === "approve"
      ? "aria-pressed:border-grass aria-pressed:bg-grass aria-pressed:text-gallifrey hover:border-grass"
      : "aria-pressed:border-red-400 aria-pressed:bg-red-400 aria-pressed:text-body hover:border-red-400";
  return (
    <button
      className={cn(
        "min-w-24 cursor-pointer rounded-[3px] border border-grey-mid bg-gallifrey px-3 py-2 text-xs font-semibold text-body transition-colors duration-180",
        color,
      )}
      type="button"
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      className="mt-3.25 cursor-pointer text-xs leading-[normal] font-semibold text-grass hover:underline"
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}
