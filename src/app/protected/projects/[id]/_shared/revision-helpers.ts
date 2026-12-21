import type { Beneficiary, ProjectCost } from "../feedback-infrastructure-reviewer/feedback-data";

/** Normalize row values by trimming strings and stripping transient UI IDs. */
function serializeRows<T extends { id: string }>(
  rows: T[],
  fields: (keyof Omit<T, "id">)[],
): string {
  return JSON.stringify(rows.map((row) => fields.map((field) => String(row[field] ?? "").trim())));
}

export function isTextEdited(current: string, initial: string, required = true): boolean {
  const trimmedCurrent = current.trim();
  if (required && trimmedCurrent.length === 0) return false;
  return trimmedCurrent !== initial.trim();
}

export function areBeneficiariesValid(rows: Beneficiary[]): boolean {
  return (
    rows.length > 0 &&
    rows.every(
      (person) =>
        person.firstname.trim().length > 0 &&
        person.surname.trim().length > 0 &&
        person.familyMembers.trim().length > 0 &&
        person.age.trim().length > 0,
    )
  );
}

export function areBeneficiariesEdited(current: Beneficiary[], initial: Beneficiary[]): boolean {
  if (!areBeneficiariesValid(current)) return false;
  return (
    serializeRows(current, ["firstname", "surname", "info", "familyMembers", "age"]) !==
    serializeRows(initial, ["firstname", "surname", "info", "familyMembers", "age"])
  );
}

export function areCostsValid(rows: ProjectCost[]): boolean {
  return (
    rows.length > 0 &&
    rows.every((cost) => cost.description.trim().length > 0 && cost.amount.trim().length > 0)
  );
}

export function areCostsEdited(current: ProjectCost[], initial: ProjectCost[]): boolean {
  if (!areCostsValid(current)) return false;
  return (
    serializeRows(current, ["description", "amount", "category"]) !==
    serializeRows(initial, ["description", "amount", "category"])
  );
}
